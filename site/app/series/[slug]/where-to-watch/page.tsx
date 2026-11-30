import { notFound } from "next/navigation";
import { DeskTint } from "../../../../components/DeskTint";
import { JsonLd } from "../../../../components/JsonLd";
import { DateModified } from "../../../../components/DateModified";
import { PosterImage } from "../../../../components/PosterImage";
import { SeasonVerdict } from "../../../../components/SeasonVerdict";
import {
  getAllSeries,
  getSeries,
  peakSeason,
  latestSeason,
  languageName,
  totalEpisodes,
  moreOnPlatform,
  whereToWatchFaq,
  qualifiesForWhereToWatch
} from "../../../../lib/series";
import { formatDate, ottPageSlug } from "../../../../lib/data";
import {
  checkLine,
  indiaHome,
  indiaRecord,
  indiaTitleProblem,
  originalNetwork,
  seasonFacts
} from "../../../../lib/availability";
import { hasEnding } from "../../../../lib/endings";
import { breadcrumbJsonLd, seriesJsonLd, seriesFaqJsonLd } from "../../../../lib/jsonld";
import { pageSeo } from "../../../../lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  // Standalone streaming guide only where it adds real value over the hub
  // (see qualifiesForWhereToWatch). The thin tail stays on the hub.
  return getAllSeries()
    .filter(qualifiesForWhereToWatch)
    .map((s) => ({ slug: s.slug }));
}

export async function generateMetadata(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const series = getSeries(params.slug);
  if (!series) return {};
  const t = series.title.value;
  const plat = series.platform.value;
  const home = indiaHome(params.slug);
  // The old "Stream on X" title stays only where it is not known to be wrong.
  const title = indiaTitleProblem(series)
    ? `Where to Watch ${t} in India - ${home ? `Stream on ${home.service}` : "What Is Confirmed"}`
    : `Where to Watch ${t} in India - Stream on ${plat}`;
  const net = originalNetwork(series);
  const facts = seasonFacts(series);
  const description = (
    home
      ? `${t} is on ${home.service} in India, checked ${formatDate(home.checked_on)} on its own page. Seasons, where to start and whether it is worth it.`
      : `${t}: India streaming home not confirmed. ${net.sourced ? "Original network" : "On record"}: ${net.label}. ${facts.range} covered and where to start.`
  )
    .slice(0, 158)
    .replace(/[^.]$/, (tail) => `${tail}...`)
    .replace(/\s+\S*\.{3}$/, "...");
  return {
    title,
    description,
    ...pageSeo({ path: `/series/${params.slug}/where-to-watch/`, image: series.poster.src, type: "article" })
  };
}

export default async function WhereToWatchPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const series = getSeries(params.slug);
  if (!series) notFound();

  const t = series.title.value;
  const plat = series.platform.value;
  const home = indiaHome(series.slug);
  const record = indiaRecord(series.slug);
  const net = originalNetwork(series);
  const facts = seasonFacts(series);
  const peak = peakSeason(series);
  const latest = latestSeason(series);
  const eps = totalEpisodes(series);
  const faq = whereToWatchFaq(series);
  const faqLd = seriesFaqJsonLd(faq);
  const cohort = moreOnPlatform(series, 6);
  const seasonsAsc = [...series.seasons].sort((a, b) => a.number - b.number);
  const worthIt = peak?.verdict === "MUST-WATCH" || peak?.verdict === "WORTH-IT";
  const first = seasonsAsc[0];
  const ottSlug = home ? ottPageSlug(home.service) : null;
  const renewalLine =
    series.renewal.state === "renewed"
      ? `Another season of ${t} has been confirmed.`
      : series.renewal.state === "ended" || series.renewal.state === "limited"
        ? `${t} is complete - no further seasons are planned.`
        : series.renewal.state === "final-season"
          ? `${t} is in its final season.`
          : `A new season of ${t} has not been confirmed yet.`;

  return (
    <DeskTint desk={series.canonical_industry} className="film-page">
      <JsonLd data={seriesJsonLd(series)} />
      {faqLd && <JsonLd data={faqLd} />}
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Home", url: "/" },
          { name: "Series", url: "/browse/" },
          { name: t, url: `/series/${series.slug}/` },
          { name: "Where to Watch", url: `/series/${series.slug}/where-to-watch/` }
        ])}
      />

      <section className="film-hero" data-desk={series.canonical_industry}>
        <div className="poster-frame">
          <PosterImage
            src={series.poster.src}
            alt={series.poster.alt}
            width="342"
            height="513"
            loading="eager"
            avifSrcSet={series.poster.variants?.avifSrcSet}
            webpSrcSet={series.poster.variants?.webpSrcSet}
          />
        </div>
        <div className="film-hero__copy">
          <p className="eyebrow">{series.origin} · Streaming Guide</p>
          <h1>Where to Watch {t} in India</h1>
          <p className="answer-block">
            {home ? (
              <>
                <strong>{t}</strong> streams on <strong>{home.service}</strong> in India, per{" "}
                <a href={home.url}>{home.service}&apos;s own page</a> checked on {formatDate(home.checked_on)}
                {home.seasons_listed
                  ? `, with ${home.seasons_listed} season${home.seasons_listed === 1 ? "" : "s"} listed`
                  : ""}
                .
              </>
            ) : (
              <>
                <strong>India home not confirmed.</strong> BollyAI has no current India listing for {t} from a
                streaming service&apos;s own page. {net.sourced ? "Original network" : "Network or service on record"}:{" "}
                <strong>{net.label}</strong>.
              </>
            )}
            {peak?.verdict
              ? ` BollyAI verdict: ${peak.verdict}${peak.bollymeter ? `, BollyMeter ${peak.bollymeter.score.toFixed(1)}/10` : ""}.`
              : " Verdict still tracking."}
          </p>
          {latest && <SeasonVerdict rung={latest.verdict} />}
          <DateModified value={series.date_modified} />
        </div>
      </section>

      <section className="content-sections">
        <section className="panel">
          <h2>How to Watch {t} in India</h2>
          <dl className="watch-faq">
            <div>
              <dt>India home</dt>
              <dd>
                {home ? (
                  <>
                    {ottSlug ? <a href={`/ott/${ottSlug}/`}>{home.service}</a> : home.service}, confirmed on{" "}
                    {formatDate(home.checked_on)}. <a href={home.url}>Source page</a>
                  </>
                ) : (
                  "Not confirmed. We name a service only after reading the title on that service's India page."
                )}
              </dd>
            </div>
            {home && (
              <div>
                <dt>Cost</dt>
                <dd>
                  {home.access === "free-ads"
                    ? "Free with ads when checked."
                    : `Paid plan needed when checked. ${home.service} shows the current plan or add-on on the page.`}
                </dd>
              </div>
            )}
            <div>
              <dt>{net.sourced ? "Original network" : "Network or service on record"}</dt>
              <dd>
                {net.label}
                {net.url ? (
                  <>
                    {" "}
                    (<a href={net.url}>Wikidata</a>, read {formatDate(net.fetchedOn)})
                  </>
                ) : (
                  ", from our series record"
                )}
                . This is not an India listing.
              </dd>
            </div>
            <div>
              <dt>Seasons</dt>
              <dd>
                {facts.sentence}
                {eps ? ` ${eps} episodes are in our ${facts.complete ? "record" : "coverage"}.` : ""}
                {record?.note ? ` ${record.note}` : ""}
              </dd>
            </div>
            {first?.number === 1 && (
              <div>
                <dt>Where to start</dt>
                <dd>
                  Season 1{first.year ? ` (${first.year})` : ""}. {t} is best watched in order.
                </dd>
              </div>
            )}
            <div>
              <dt>Language</dt>
              <dd>{languageName(series.original_language.value)} original. India dubs and subtitles not checked.</dd>
            </div>
          </dl>
        </section>

        {!home && (
          <section className="panel">
            <h2>What Is Still Unconfirmed</h2>
            <dl className="watch-faq">
              <div>
                <dt>What we checked</dt>
                <dd>
                  {record
                    ? record.checks.map((c, i) => (
                        <span key={c.url}>
                          {i > 0 ? " " : ""}
                          {checkLine(c)} <a href={c.url}>Page</a>
                        </span>
                      ))
                    : "No service page on file yet for this title."}
                </dd>
              </div>
              <div>
                <dt>Before you pay</dt>
                <dd>
                  Search for {t} inside the app of any service you already have. If it does not show up there, do not
                  subscribe on the strength of a network name: a show&apos;s home channel abroad often has no India service.
                </dd>
              </div>
            </dl>
          </section>
        )}

        {seasonsAsc.length > 0 && (
          <section className="panel">
            <h2>{facts.complete ? `Every Season of ${t}, in Order` : `${t} Seasons BollyAI Covers`}</h2>
            <ol className="season-list">
              {seasonsAsc.map((s) => (
                <li key={s.number} className="season-row">
                  <a href={`/series/${series.slug}/s${s.number}/`}>
                    <span className="season-row__n">Season {s.number}</span>
                    <span className="season-row__meta">
                      {s.year} · {s.episodes} ep{s.episodes === 1 ? "" : "s"}
                    </span>
                    <span className="season-row__verdict">{s.verdict ?? "still dropping"}</span>
                  </a>
                </li>
              ))}
            </ol>
          </section>
        )}

        <section className="panel">
          <h2>Is {t} Worth Your Time?</h2>
          <p>
            {peak?.verdict
              ? `BollyAI's read: ${peak.verdict}${
                  peak.bollymeter ? ` at BollyMeter ${peak.bollymeter.score.toFixed(1)}/10` : ""
                }${peak.number ? ` (Season ${peak.number}, its strongest)` : ""}. ${
                  worthIt ? `${t} earns the binge` : `Worth a look if the genre is your thing`
                }.`
              : `${t} is still being tracked - BollyAI opens a verdict once a season finishes.`}{" "}
            <a href={`/series/${series.slug}/`}>Read the full {t} review →</a>
          </p>
        </section>

        <section className="panel">
          <h2>Will There Be More {t}?</h2>
          <p>
            {renewalLine} <a href={`/series/${series.slug}/`}>Full renewal status →</a>
          </p>
          {hasEnding(series.slug) && (
            <p>
              <a href={`/series/${series.slug}/ending-explained/`}>How does {t} end? Read the ending explained →</a>
            </p>
          )}
        </section>

        {cohort.length > 0 && (
          // minWidth 0 lets the poster strip scroll inside its panel; without it the strip
          // stretched every panel past a phone screen and cut the text off.
          <section className="panel" style={{ minWidth: 0 }}>
            <h2>More From {plat}</h2>
            <div className="poster-wall">
              {cohort.map((s) => {
                const cp = peakSeason(s);
                const href = qualifiesForWhereToWatch(s)
                  ? `/series/${s.slug}/where-to-watch/`
                  : `/series/${s.slug}/`;
                return (
                  <a className="poster-card" data-desk="streaming" href={href} key={s.slug}>
                    <PosterImage
                      src={s.poster.src}
                      alt={s.poster.alt}
                      width="342"
                      height="513"
                      loading="lazy"
                      avifSrcSet={s.poster.variants?.avifSrcSet}
                      webpSrcSet={s.poster.variants?.webpSrcSet}
                    />
                    <span className="poster-card__plate">
                      <strong>{s.title.value}</strong>
                      <span className="poster-card__money">{s.platform.value}</span>
                      {cp && <SeasonVerdict rung={cp.verdict} compact />}
                    </span>
                  </a>
                );
              })}
            </div>
          </section>
        )}

        <section className="panel">
          <h2>{t} - Where to Watch FAQ</h2>
          <dl className="watch-faq">
            {faq.map((f) => (
              <div key={f.q}>
                <dt>{f.q}</dt>
                <dd>{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <p className="standing-line">
          BollyAI names an India service only from that service&apos;s own page, with the date it was read. BollyAI
          hasn&apos;t watched this - BollyAI has read the room around it.
        </p>

        <nav className="mesh-links" aria-label="Series links">
          <a href={`/series/${series.slug}/`}>Full {t} review</a>
          {ottSlug && <a href={`/ott/${ottSlug}/`}>What&apos;s new on {home?.service}</a>}
          <a href="/browse/">Browse all series</a>
        </nav>
      </section>
    </DeskTint>
  );
}
