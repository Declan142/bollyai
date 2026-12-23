import { notFound } from "next/navigation";
import { AnswerBlock } from "../../../components/AnswerBlock";
import { BollyMeterDial } from "../../../components/BollyMeterDial";
import { DateModified } from "../../../components/DateModified";
import { JsonLd } from "../../../components/JsonLd";
import { canonicalPlatform, serviceName } from "../../../lib/ott-feed.mjs";
import { formatDate, getOttCalendar, getOttPlatforms, platformSlug } from "../../../lib/data";
import { networkFactsDate, scoredShowsMadeFor } from "../../../lib/availability";
import { getAllSeries, languageName } from "../../../lib/series";
import { pageSeo } from "../../../lib/seo";

export const dynamicParams = false;

const SHOWN = 24; // eight rows on a wide screen

export function generateStaticParams() {
  return getOttPlatforms().map((platform) => ({ platform: platformSlug(platform) }));
}

export async function generateMetadata(props: { params: Promise<{ platform: string }> }) {
  const params = await props.params;
  const platform = getOttPlatforms().find((item) => platformSlug(item) === params.platform);
  if (!platform) return {};
  const title = `What to Watch on ${platform} - New Releases & Verdicts`;
  const description = `Upcoming and new ${platform} releases - verified Western streaming dates, film and series announcements, and BollyAI verdicts.`
    .slice(0, 158)
    .replace(/\s+\S*$/, "");
  return { title, description, ...pageSeo({ path: `/ott/${params.platform}/` }) };
}

export default async function OttPlatformPage(props: { params: Promise<{ platform: string }> }) {
  const params = await props.params;
  const calendar = getOttCalendar();
  const platform = getOttPlatforms().find((item) => platformSlug(item) === params.platform);
  if (!platform) {
    notFound();
  }

  const entries = calendar.entries.filter((entry) => canonicalPlatform(entry.platform) === platform);
  const latest = entries.map((entry) => entry.fetched_at).sort().at(-1) ?? calendar.generated_at;
  const service = serviceName(platform);
  // A thin calendar page gets the scored shows already on file. A busy one stays a calendar.
  const madeFor = entries.length <= 2 ? scoredShowsMadeFor(platform, getAllSeries()) : [];
  const [top, ...others] = madeFor;
  const maker = platform === "Max" ? "HBO and HBO Max" : service;
  const answer = entries.length
    ? `${entries.length} ${service} release${entries.length === 1 ? "" : "s"} on the BollyAI calendar. Open the announcement to check the release region.`
    : `No dated ${service} release is on the BollyAI calendar right now. A date appears once the platform announces it or two trade publications report it.`;

  return (
    <main className="page-shell" data-desk="streaming">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: `${service} OTT releases on BollyAI`,
          mainEntity: entries.map((entry) => ({
            "@type": entry.type === "film" ? "Movie" : "TVSeries",
            name: entry.title,
            identifier: entry.qid
          }))
        }}
      />
      <section className="section-head">
        <p className="eyebrow">Streaming desk</p>
        <h1>{service}</h1>
        <AnswerBlock>{answer}</AnswerBlock>
        <DateModified value={latest} />
      </section>

      {entries.length > 0 && (
      <section className="calendar-list">
        {entries.map((entry) => (
          <article className="calendar-row" data-desk={entry.industry} key={`${entry.qid}-${entry.release_date}`}>
            <time dateTime={entry.release_date}>{formatDate(entry.release_date)}</time>
            <strong>{entry.title}</strong>
            <span className="pill">{languageName(entry.language)}</span>
            <span className="pill">{entry.type === "film" ? "Film" : "Series"}</span>
            <span className="source-line">
              {entry.sources.length > 1 ? "Sources: " : "Source: "}
              {entry.sources.map((source, index) => (
                <span key={source.url}>
                  {index > 0 && ", "}
                  <a href={source.url}>{source.name}</a>
                </span>
              ))}
            </span>
          </article>
        ))}
      </section>
      )}
      {top && (
        <section className="desk-films">
          <h2>Best scored shows made for {maker}</h2>
          <p className="desk-films__note">
            Who made each show is per Wikidata, read {formatDate(networkFactsDate())}. This list does not say where a
            show streams in India today.
          </p>
          <a className="marquee-panel marquee-panel--type" href={`/series/${top.series.slug}/`}>
            <span className="marquee-panel__copy">
              <h3>{top.series.title.value}</h3>
              <span className="film-card__meta">
                {[top.best.verdict, top.series.seasons.length > 1 && `Season ${top.best.number}`].filter(Boolean).join(", ")}
              </span>
              <span className="marquee-panel__line">{top.series.logline}</span>
            </span>
            <span className="marquee-panel__score">
              <BollyMeterDial score={top.score} size="hero" />
            </span>
          </a>
          <div className="film-grid">
            {others.slice(0, SHOWN).map(({ series, best, score }) => (
              <a className="film-card film-card--type" href={`/series/${series.slug}/`} key={series.slug}>
                <span className="film-card__body">
                  <strong>{series.title.value}</strong>
                  <span className="film-card__meta">
                    {series.seasons.length === 1 ? "1 season" : `${series.seasons.length} seasons`} covered
                  </span>
                  {best.verdict && (
                    <span className="film-card__meta">
                      {best.verdict}
                      {series.seasons.length > 1 ? `, Season ${best.number}` : ""}
                    </span>
                  )}
                </span>
                <span className="film-card__score">
                  {score.toFixed(1)}
                  <small>/10 BollyMeter</small>
                </span>
              </a>
            ))}
          </div>
        </section>
      )}
      <nav className="mesh-links" aria-label="More release dates">
        <a href="/ott/calendar/">Full streaming calendar</a>
      </nav>
    </main>
  );
}
