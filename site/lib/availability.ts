import fs from "node:fs";
import path from "node:path";
import {
  recordErrors,
  titlePage,
  titleMayNameService,
  madeForLine,
  madeOnlyFor,
  networkLabel,
  watchLine,
  type AvailabilityRecord,
  type NetworkRow,
  type TitlePage
} from "./availability-core.mjs";
import { formatDate } from "./data";
import type { Series } from "./series";

const root = path.resolve(process.cwd(), "..", "data", "availability");
let records: Map<string, AvailabilityRecord> | null = null;
let networks: Record<string, NetworkRow> | null = null;
let networkDate = "";

function loadRecords(): Map<string, AvailabilityRecord> {
  if (records) return records;
  const map = new Map<string, AvailabilityRecord>();
  const dir = path.join(root, "in");
  const errors: string[] = [];
  for (const file of fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")) : []) {
    const slug = file.replace(/\.json$/, "");
    const record = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    errors.push(...recordErrors(record, slug));
    map.set(slug, record as AvailabilityRecord);
  }
  // Fail the build rather than publish an availability claim that has no valid source.
  if (errors.length) throw new Error(`data/availability/in is invalid:\n${errors.join("\n")}`);
  records = map;
  return map;
}

function networkRow(slug: string): NetworkRow | null {
  if (!networks) {
    const file = path.join(root, "original-network.json");
    const raw = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { series: {}, fetched_on: "" };
    networks = raw.series as Record<string, NetworkRow>;
    networkDate = raw.fetched_on;
  }
  return networks[slug] ?? null;
}

export function indiaRecord(slug: string): AvailabilityRecord | null {
  return loadRecords().get(slug) ?? null;
}

export function indiaPage(slug: string): TitlePage | null {
  return titlePage(indiaRecord(slug));
}

export function titleNamesService(series: Series): boolean {
  return titleMayNameService(series.platform.value, indiaRecord(series.slug));
}

export type OriginalNetwork = { label: string; sourced: boolean; url: string | null; fetchedOn: string };

// The original network per Wikidata when we could match the entity. Otherwise the network or
// service in our own record, labelled as exactly that, because that field mixes the two.
export function originalNetwork(series: Series): OriginalNetwork {
  const row = networkRow(series.slug);
  if (row?.networks.length) {
    return { label: networkLabel(row), sourced: true, url: `https://www.wikidata.org/wiki/${row.qid}`, fetchedOn: networkDate };
  }
  return { label: series.platform.value, sourced: false, url: null, fetchedOn: "" };
}

// Services whose Wikidata network goes by another name than our hub's.
const HUB_NETWORKS: Record<string, string[]> = {
  Max: ["HBO", "HBO Max", "Max"],
  "Apple TV+": ["Apple TV", "Apple TV+"],
  "Prime Video": ["Amazon Prime Video", "Prime Video"]
};

// Scored shows made for a service, best first. Only shows whose Wikidata row names no other
// network count, so this says who a show was made for. It says nothing on where it streams in India.
export function scoredShowsMadeFor(platform: string, all: Series[]) {
  const names = HUB_NETWORKS[platform] ?? [platform];
  return all
    .filter((series) => madeOnlyFor(networkRow(series.slug), names))
    .flatMap((series) => {
      const [best] = series.seasons
        .filter((season) => season.bollymeter)
        .sort((a, b) => b.bollymeter!.score - a.bollymeter!.score);
      return best ? [{ series, best, score: best.bollymeter!.score }] : [];
    })
    .sort((a, b) => b.score - a.score || a.series.title.value.localeCompare(b.series.title.value));
}

export const networkFactsDate = () => (networkRow(""), networkDate);

export type SeasonFacts = {
  complete: boolean; // our season set is the whole run
  range: string; // "Seasons 1 to 3"
  covered: number;
  total: number | null; // Wikidata's count, when it has one
  sentence: string;
};

// "Complete" needs an ended show, an unbroken run from Season 1, and the same count on Wikidata.
export function seasonFacts(series: Series): SeasonFacts {
  const nums = series.seasons.map((s) => s.number).sort((a, b) => a - b);
  const covered = nums.length;
  const unbroken = nums.every((n, i) => n === i + 1);
  const total = networkRow(series.slug)?.seasons_total ?? null;
  const over = series.status === "ended" || series.status === "limited";
  const complete = covered > 0 && unbroken && over && total === covered;
  const range = !covered
    ? "no seasons"
    : covered === 1
      ? `Season ${nums[0]}`
      : unbroken
        ? `Seasons 1 to ${covered}`
        : `Seasons ${nums.join(", ")}`;
  const t = series.title.value;
  const sentence = complete
    ? `${t} ran for ${covered} season${covered === 1 ? "" : "s"}, and BollyAI covers the full run.`
    : `BollyAI covers ${range} of ${t}. ${total && total > covered ? `Wikidata lists ${total} seasons.` : "We have not confirmed the total number of seasons."}`;
  return { complete, range, covered, total, sentence };
}

// The one India answer used by the hub FAQ, its JSON-LD and the where-to-watch page.
export function indiaAnswer(series: Series): string {
  const t = series.title.value;
  const page = indiaPage(series.slug);
  if (page) return `A title page for ${t} exists on ${page.service} in India (read on ${formatDate(page.checked_at)}). Seasons are not confirmed, and the page does not say whether the base plan is enough or a paid add-on is needed.`;
  const net = originalNetwork(series);
  const where = net.sourced ? `It was made for ${net.label}, per Wikidata.` : `Our series record lists ${net.label}, which is not proof of an India listing.`;
  return `We have not confirmed where ${t} streams in India. BollyAI has no current listing from a streaming service's own India page. ${where}`;
}

export function checkLine(check: AvailabilityRecord["checks"][number]): string {
  const when = formatDate(check.fetched_at);
  if (check.result === "title_page") return `${check.service} India had a title page on ${when}. Seasons and plan not confirmed.`;
  if (check.result === "not_available_notice")
    return `${check.service} India has a page for the title, but on ${when} it said the title is not available to watch in India.`;
  return `${check.service} India: the title's address did not open a page for the show on ${when}.`;
}

// The India line on a watch-list card. slug is null for a pick with no series page here.
export function watchCardLine(slug: string | null): string {
  const page = slug ? indiaPage(slug) : null;
  const made = slug ? madeForLine(networkRow(slug)) : "";
  return watchLine(page, page ? formatDate(page.checked_at) : "") + made;
}
