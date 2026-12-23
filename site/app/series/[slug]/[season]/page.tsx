import { notFound } from "next/navigation";
import { AnswerBlock } from "../../../../components/AnswerBlock";
import { BollyMeter } from "../../../../components/BollyMeter";
import { CriticConsensus } from "../../../../components/CriticConsensus";
import { DateModified } from "../../../../components/DateModified";
import { DeskTint } from "../../../../components/DeskTint";
import { JsonLd } from "../../../../components/JsonLd";
import { PosterImage } from "../../../../components/PosterImage";
import { SeasonVerdict } from "../../../../components/SeasonVerdict";
import { formatDate } from "../../../../lib/data";
import { getDna, seasonDna } from "../../../../lib/dna";
import { getEpisodeBreakdown, epPath } from "../../../../lib/episodes";
import { getAllSeries, getSeries } from "../../../../lib/series";
import { hasEnding } from "../../../../lib/endings";
import { breadcrumbJsonLd, seasonReviewJsonLd, episodeReviewsJsonLd } from "../../../../lib/jsonld";
import { ogImage, pageSeo } from "../../../../lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return getAllSeries().flatMap((s) =>
    s.seasons.map((season) => ({ slug: s.slug, season: `s${season.number}` }))
  );
}

export async function generateMetadata(props: { params: Promise<{ slug: string; season: string }> }) {
  const params = await props.params;
  const series = getSeries(params.slug);
  if (!series) return {};
  const num = Number(params.season.replace(/^s/, ""));
  const season = series.seasons.find((s) => s.number === num);
  if (!season) return {};
  const t = series.title.value;
  const score = season.bollymeter ? `, BollyMeter ${season.bollymeter.score.toFixed(1)}/10` : "";
  const title = season.verdict
    ? `${t} Season ${num} Review: ${season.verdict}${score}`
    : `${t} Season ${num} Review - Is It Worth Watching?`;
  const lead = season.verdict
    ? `${t} Season ${num} verdict: ${season.verdict}${score}. `
    : `${t} Season ${num} - BollyAI opens a verdict once the season finishes. `;
  const description = (lead + (season.review_body ?? "")).slice(0, 158).replace(/\s+\S*$/, "");
  return { title, description, ...pageSeo({ path: `/series/${params.slug}/s${num}/`, image: ogImage(series.slug, num) ?? ogImage(series.slug) ?? series.poster.src, type: "article" }) };
}

export default async function SeasonPage(props: { params: Promise<{ slug: string; season: string }> }) {
  const params = await props.params;
  const series = getSeries(params.slug);
  if (!series) notFound();
  const num = Number(params.season.replace(/^s/, ""));
  const season = series.seasons.find((s) => s.number === num);
  if (!season) notFound();

  const review = seasonReviewJsonLd(series, season);
  const episodeLd = episodeReviewsJsonLd(series, season);
  const episodeReviews = season.episode_reviews ?? [];
  const dna = seasonDna(getDna(series.slug), season.number);

  return (
    <DeskTint desk={series.canonical_industry} className="film-page">
      {review && <JsonLd data={review} />}
      {episodeLd && episodeLd.map((ld, i) => <JsonLd key={`ep-${i}`} data={ld} />)}
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Home", url: "/" },
          { name: "Series", url: "/browse/" },
          { name: series.title.value, url: `/series/${series.slug}/` },
          { name: `Season ${season.number}`, url: `/series/${series.slug}/s${season.number}/` }
        ])}
      />

      <section className="film-hero" data-desk={series.canonical_industry}>
        <div className="poster-frame">
          <PosterImage src={series.poster.src} alt={series.poster.alt} width="342" height="513" fetchPriority="high" loading="eager" />
        </div>
        <div className="film-hero__copy">
          <p className="eyebrow">
            {series.title.value} · Season {season.number}
          </p>
          <h1>
            {series.title.value} Season {season.number}
          </h1>
          <AnswerBlock>
            {season.verdict
              ? `${series.title.value} Season ${season.number} is a ${season.verdict}${season.bollymeter ? `, BollyMeter ${season.bollymeter.score.toFixed(1)}/10` : ""}. ${season.episodes} episode${season.episodes === 1 ? "" : "s"}, first released ${formatDate(season.release_date.value)}.`
              : `${series.title.value} Season ${season.number} is still dropping. BollyAI opens a verdict once the season finishes.`}
          </AnswerBlock>
          <SeasonVerdict rung={season.verdict} />
          {season.bollymeter && <BollyMeter score={season.bollymeter.score} basis={season.bollymeter.basis} />}
          <DateModified value={series.date_modified} />
        </div>
      </section>

      <section className="content-sections">
        <section className="panel">
          <h2>What BollyAI Thinks</h2>
          <p>{season.review_body}</p>
          <p className="standing-line">
            BollyAI hasn&apos;t watched this. BollyAI has read everyone who has.
          </p>
        </section>

        <section className="panel">
          <h2>The Room</h2>
          <CriticConsensus season={season} />
        </section>

        {dna.length > 0 && (
          <div className="dna-disclosure">
            <span className="dna-disclosure__k">PRIMARY TEXT</span>
            <p>
              BollyAI ran every line of dialogue of this season through its engine - {""}
              {dna.reduce((a, e) => a + e.words, 0).toLocaleString()} words across {dna.length} episodes.
              Episode breakdowns below are grounded in that text.
            </p>
          </div>
        )}

        {episodeReviews.length > 0 && (
          <section className="panel">
            <h2>Standout Episodes</h2>
            <p className="panel-sub">
              The hours worth arguing about - premieres, finales, and the turning points. BollyAI reads the room episode by episode.
            </p>
            <ol className="episode-list">
              {[...episodeReviews]
                .sort((a, b) => a.number - b.number)
                .map((ep) => {
                  const hasRichReview = !!ep.review_body;
                  const hasBreakdown = !!getEpisodeBreakdown(series.slug, season.number, ep.number);
                  const hasPage = hasRichReview || hasBreakdown;
                  const scoreVal = ep.verdict?.score ?? ep.bollymeter;
                  return (
                    <li key={ep.number} className={`episode-card${hasRichReview ? " episode-card--rich" : ""}`}>
                      <div className="episode-card__head">
                        <span className="episode-card__n">E{ep.number}</span>
                        <span className="episode-card__title">{ep.title}</span>
                        {scoreVal != null && (
                          <span className="episode-card__score">{Number(scoreVal).toFixed(1)}</span>
                        )}
                      </div>
                      {hasRichReview && ep.verdict ? (
                        <p className="episode-card__one-liner">{ep.verdict.one_liner}</p>
                      ) : (
                        <p className="episode-card__body">{ep.spoiler_free}</p>
                      )}
                      {ep.the_moment && (
                        <p className="episode-card__moment">
                          <strong>The moment:</strong> {ep.the_moment}
                        </p>
                      )}
                      {!hasRichReview && ep.critic_note && (
                        <p className="episode-card__critic">
                          &ldquo;{ep.critic_note.text}&rdquo;{" "}
                          <a href={ep.critic_note.url}>- {ep.critic_note.source}</a>
                        </p>
                      )}
                      {hasPage && (
                        <a className="episode-card__more" href={epPath(series.slug, season.number, ep.number)}>
                          {hasRichReview ? `Full review of E${ep.number} →` : `Full recap + breakdown of E${ep.number} →`}
                        </a>
                      )}
                    </li>
                  );
                })}
            </ol>
          </section>
        )}

        {season.season_over_season && (
          <section className="panel">
            <h2>Season Over Season</h2>
            <p>{season.season_over_season}</p>
          </section>
        )}

        <nav className="mesh-links" aria-label="Series links">
          <a href={`/series/${series.slug}/`}>All seasons of {series.title.value}</a>
          {hasEnding(series.slug) && (
            <a href={`/series/${series.slug}/ending-explained/`}>
              {series.title.value} ending explained
            </a>
          )}
          <a href="/browse/">Back to Series</a>
          <a href="/ott/calendar/">OTT calendar</a>
        </nav>
      </section>
    </DeskTint>
  );
}
