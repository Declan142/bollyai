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
  languageLine,
  languageName,
  totalEpisodes,
  moreOnPlatform,
  whereToWatchFaq,
  qualifiesForWhereToWatch,
  type Series
} from "../../../../lib/series";
import { formatDate, ottPageSlug } from "../../../../lib/data";
import {
  checkLine,
  indiaPage,
  indiaRecord,
  originalNetwork,
  seasonFacts,
  titleNamesService
} from "../../../../lib/availability";
import { whereToWatchHeading, whereToWatchName, whereToWatchTitle } from "../../../../lib/availability-core.mjs";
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

function pageName(series: Series): string {
  return whereToWatchName(series, getAllSeries().filter(qualifiesForWhereToWatch));
}

export async function generateMetadata(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const series = getSeries(params.slug);
  if (!series) return {};
  const t = series.title.value;
  const page = indiaPage(params.slug);
  // A service is named only while a title page on that same service is on file.
  const title = whereToWatchTitle(pageName(series), page, titleNamesService(series));
  const net = originalNetwork(series);
  const facts = seasonFacts(series);
  const description = (
    page
      ? `A title page for ${t} exists on ${page.service} in India (${formatDate(page.checked_at)}). Seasons and plan not confirmed. Where to start, worth it or not.`
      : `${t}: India streaming home not confirmed. ${net.sourced ? "Made for" : "On record"}: ${net.label}. BollyAI covers ${facts.range}.`
  )
    .slice(0, 158)
    .replace(/[^.]$/, (tail) => `${tail}...`)
    .replace(/\s+\S*\.{3}$/, "...");
  return {
    title: { absolute: title },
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
  const page = indiaPage(series.slug);
  const record = indiaRecord(series.slug);
  const net = originalNetwork(series);
  const facts = seasonFacts(series);
  const peak = peakSeason(series);
  const eps = totalEpisodes(series);
  const faq = whereToWatchFaq(series);
  const faqLd = seriesFaqJsonLd(faq);
  const cohort = moreOnPlatform(series, 6);
  const seasonsAsc = [...series.seasons].sort((a, b) => a.number - b.number);
  const worthIt = peak?.verdict === "MUST-WATCH" || peak?.verdict === "WORTH-IT";
  const modified =
    page && Date.parse(page.checked_at) > Date.parse(series.date_modified) ? page.checked_at : series.date_modified;
  const first = seasonsAsc[0];
  const ottName = page ? page.service : plat;
  const ottSlug = ottPageSlug(ottName);
  const renewalLine =
    series.renewal.state === "renewed"
      ? `Another season of ${t} has been confirmed.`
      : series.renewal.state === "ended" || series.renewal.state === "limited"
        ? `The original run of ${t} is complete.`
        : series.renewal.state === "final-season"
          ? `${t} is ending with its final season.`
          : `No further season of ${t} has been confirmed yet.`;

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
          <h1>{whereToWatchHeading(pageName(series))}</h1>
          <p className="answer-block">
            {page ? (
              <>
                A <a href={page.url}>title page</a> for <strong>{t}</strong> exists on{" "}
                <strong>{page.service}</strong> in India (read {formatDate(page.checked_at)}). Seasons are not
                confirmed, and neither is the plan or add-on it needs.
              </>
            ) : (
              <>
                <strong>We have not confirmed where {t} streams in India.</strong> BollyAI has no current listing from a
                streaming service&apos;s own India page. {net.sourced ? "It was made for" : "Our record lists"}{" "}
                <strong>{net.label}</strong>.
              </>
            )}
            {peak?.verdict
              ? ` BollyAI verdict: ${peak.verdict}${peak.bollymeter ? `, BollyMeter ${peak.bollymeter.score.toFixed(1)}/10` : ""}${peak.bollymeter && series.seasons.length > 1 ? `, from Season ${peak.number}, its top-scored season` : ""}.`
              : " Verdict still tracking."}
          </p>
          {/* Same season as the answer above, so the page never gives two verdicts. */}
          {peak && <SeasonVerdict rung={peak.verdict} />}
          <DateModified value={modified} />
        </div>
      </section>

      <section className="content-sections">
        <section className="panel">
          <h2>How to Watch {t} in India</h2>
          <dl className="watch-faq">
            <div>
              <dt>Watch in India on</dt>
              <dd>
                {page ? (
                  <>
                    Title page on {ottSlug ? <a href={`/ott/${ottSlug}/`}>{page.service}</a> : page.service},
                    read {formatDate(page.checked_at)} without signing in. <a href={page.url}>Source page</a>
                  </>
                ) : (
                  "Not confirmed yet."
                )}
              </dd>
            </div>
            {page && (
              <div>
                <dt>Plan</dt>
                <dd>Not confirmed. The page does not say if the base plan is enough or a paid add-on is needed.</dd>
              </div>
            )}
            <div>
              <dt>{net.sourced ? "Made for" : "Listed in our record as"}</dt>
              <dd>
                {net.label}
                {net.url ? (
                  <>
                    {" "}
                    (<a href={net.url}>Wikidata</a>, read {formatDate(net.fetchedOn)})
                  </>
                ) : null}
                . This is not an India listing.
              </dd>
            </div>
            <div>
              <dt>Seasons</dt>
              <dd>
                {facts.sentence}
                {eps ? ` Our record has ${eps} episodes.` : ""}
                {page ? " Which of them play in India is not confirmed." : ""}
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
              <dd>{languageName(series.original_language.value)} original. {languageLine(page) || "India dubs and subtitles not checked."}</dd>
            </div>
          </dl>
        </section>

        <section className="panel">
          <h2>{record ? "What Is Still Unconfirmed" : "Before You Subscribe"}</h2>
          <dl className="watch-faq">
            {record && (
              <div>
                <dt>What we checked</dt>
                <dd>
                  {record.checks.map((c, i) => (
                    <span key={c.url}>
                      {i > 0 ? " " : ""}
                      {checkLine(c)} <a href={c.url}>See the {c.service} page</a>
                    </span>
                  ))}
                </dd>
              </div>
            )}
            <div>
              <dt>{record ? "Before you pay" : "Check the app first"}</dt>
              <dd>
                Search for {t} inside the app of any service you already have. Do not start a plan or add-on for it until
                the app shows the season you want.
              </dd>
            </div>
          </dl>
        </section>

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
              : `BollyAI has not given ${t} a verdict yet.`}{" "}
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
            <h2>More Shows to Explore</h2>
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
                      <span className="poster-card__money">{s.origin}</span>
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
          {ottSlug && <a href={`/ott/${ottSlug}/`}>What&apos;s new on {ottName}</a>}
          <a href="/browse/">Browse all series</a>
        </nav>
      </section>
    </DeskTint>
  );
}
