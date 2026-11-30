// India availability truth gate, shared by the pages, the Ask index, the build lint and tests.
// A page may say a title is on a service in India only while a dated record that points at
// the service's own India page is fresh. Everything else is "not confirmed".

export const RECORD_MAX_AGE_DAYS = 180;
const dayMs = 86_400_000;

// Service name -> the only URL shapes accepted as first-party India evidence.
const FIRST_PARTY = {
  Netflix: [/^https:\/\/www\.netflix\.com\/in\/title\/\d+$/],
  JioHotstar: [/^https:\/\/www\.hotstar\.com\/in\/(shows|tv|movies)\/[a-z0-9-]+\/\d+$/],
  "Apple TV": [/^https:\/\/tv\.apple\.com\/in\/(show|movie)\/[a-z0-9-]+\/umc\.cmc\.[a-z0-9]+$/],
  "Prime Video": [/^https:\/\/www\.primevideo\.com\/(region\/eu\/)?detail\/[A-Z0-9]+\/?$/, /^https:\/\/www\.aboutamazon\.in\/news\/.+/],
  SonyLIV: [/^https:\/\/www\.sonyliv\.com\/shows\/.+/],
  ZEE5: [/^https:\/\/www\.zee5\.com\/(web-series|tv-shows|movies)\/.+/]
};

const BANNED = /justwatch|imdb|letterboxd|themoviedb|tmdb/i;
const RESULTS = new Set(["listed", "not_available_notice", "no_title_page"]);
const ACCESS = new Set(["subscription", "free-ads"]);

// Services a title may keep in its <title> while its record is still pending. This is about
// wording already on the page, never proof that a given show is on the service.
const INDIA_SERVICES = new Set([
  "netflix", "prime video", "amazon prime video", "apple tv", "apple tv+", "jiohotstar", "sonyliv", "zee5",
  "mx player", "amazon mx player", "youtube", "crunchyroll", "lionsgate play", "mubi", "discovery+",
  "hbo max", "mgm+", "amc+"
]);

export function isoDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value)) return NaN;
  const t = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === value ? t : NaN;
}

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
    const shapes = FIRST_PARTY[c?.service];
    if (!shapes) bad(`unknown service ${c?.service}`);
    else if (!shapes.some((re) => re.test(String(c.url)))) bad(`not a first-party India URL: ${c.url}`);
    const day = isoDay(c?.fetched_on);
    if (!Number.isFinite(day)) bad("check needs fetched_on YYYY-MM-DD");
    else if (day > now + dayMs) bad("check is dated in the future");
    if (!RESULTS.has(c?.result)) bad(`bad check result ${c?.result}`);
    if (typeof c?.page_says !== "string" || !c.page_says.trim()) bad("check needs page_says");
  }
  if (record.checked_on !== checks.map((c) => c?.fetched_on).sort().at(-1)) bad("checked_on must equal the newest check");
  if (record.status === "confirmed") {
    const h = record.home;
    if (!h || !ACCESS.has(h.access)) bad("confirmed needs home.service and home.access");
    else {
      if (!(h.seasons_listed === null || (Number.isInteger(h.seasons_listed) && h.seasons_listed > 0))) bad("seasons_listed must be a positive integer or null");
      if (!checks.some((c) => c.service === h.service && c.result === "listed")) bad("confirmed home has no listed check on that service");
    }
  } else if (record.status === "unconfirmed") {
    if (record.home !== null) bad("unconfirmed must have home null");
    if (checks.some((c) => c?.result === "listed")) bad("unconfirmed record carries a listed check");
  } else bad(`bad status ${record.status}`);
  return errors;
}

// The check that supports the confirmed home, while it is fresh. Null means "not confirmed".
export function confirmedHome(record, now = Date.now()) {
  if (!record || record.status !== "confirmed") return null;
  const check = record.checks
    .filter((c) => c.service === record.home.service && c.result === "listed")
    .sort((a, b) => b.fetched_on.localeCompare(a.fetched_on))[0];
  if (!check || now - isoDay(check.fetched_on) > RECORD_MAX_AGE_DAYS * dayMs) return null;
  return { ...record.home, url: check.url, checked_on: check.fetched_on };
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

// Why the old "Stream on <platform>" title cannot stand, or null when it may stay as it is.
export function titleProblem(platform, record, now = Date.now()) {
  const home = confirmedHome(record, now);
  const foreign = platform.split("/").map((t) => t.trim()).filter((t) => t && !INDIA_SERVICES.has(t.toLowerCase()));
  if (foreign.length) return `names ${foreign.join(", ")} as the India home`;
  if (home && !sameService(platform, home.service)) return `first-party page names ${home.service}, not ${platform}`;
  const denied = record?.checks.find((c) => c.result === "not_available_notice" && sameService(platform, c.service));
  if (denied && !home) return `${denied.service} says the title is not available in India`;
  return null;
}
