import { notFound } from "next/navigation";
import { BollyMeter } from "../../../../components/BollyMeter";
import { DeskTint } from "../../../../components/DeskTint";
import { FilmCard } from "../../../../components/FilmCard";
import { FilmHero } from "../../../../components/FilmHero";
import { JsonLd } from "../../../../components/JsonLd";
import { filmFactLine, filmHome, filmRelease, formatDate, getAllFilms, getFilm, type Film } from "../../../../lib/data";
import { getDesk } from "../../../../lib/desks";
import { breadcrumbJsonLd, reviewJsonLd } from "../../../../lib/jsonld";
import { pageSeo } from "../../../../lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return getAllFilms().map((film) => ({
    desk: film.canonical_industry,
    slug: film.slug
  }));
}

// A film with no score is named for what its page holds, and only the parts it really has.
function unscoredTitle(film: Film): string | { absolute: string } {
  const parts = [
    filmRelease(film) && "release date",
    film.credits?.cast.length && "cast",
    filmHome(film) && "where it streams"
  ].filter((part): part is string => Boolean(part));
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0] ?? "film facts";
  const title = `${film.title.value}: ${list}`;
  // Same limit as the where-to-watch titles: the site name goes when it would pass 60 characters.
  return `${title} | BollyAI`.length > 60 ? { absolute: title } : title;
}

function unscoredDescription(film: Film): string {
  const { director = [], cast = [] } = film.credits ?? {};
  return [
    filmFactLine(film),
    director.length > 0 && `Directed by ${director.join(" and ")}.`,
    cast.length > 0 && `Cast includes ${cast.slice(0, 3).join(", ")}.`,
    "BollyAI has not scored it."
  ]
    .filter((sentence): sentence is string => Boolean(sentence))
    .reduce((text, sentence) => (`${text} ${sentence}`.trim().length > 158 ? text : `${text} ${sentence}`.trim()), "");
}

export async function generateMetadata(props: { params: Promise<{ desk: string; slug: string }> }) {
  const params = await props.params;
  const film = getFilm(params.desk, params.slug);
  if (!film) return {};
  const filmTitle = film.title.value;
  const rung = film.verdict.ladder_rung;
  const score = film.bollymeter ? film.bollymeter.score.toFixed(1) : null;
  const title = rung && score
    ? `${filmTitle} Review: ${rung}, BollyMeter ${score}/10`
    : rung
    ? `${filmTitle} Review: ${rung} Trade Verdict`
    : score
    ? `${filmTitle} Review: BollyMeter ${score}/10`
    : unscoredTitle(film);
  const verdictPart = rung
    ? `Verdict: ${rung}${score ? `, BollyMeter ${score}/10` : ""}.`
    : score
    ? `BollyMeter ${score}/10, verdict still open.`
    : film.status === "live" ? "Verdict tracking, run not closed yet." : "No BollyAI verdict yet.";
  const raw = `Is ${filmTitle} worth watching? ${verdictPart} ${film.logline}`;
  const description = !rung && !score ? unscoredDescription(film) : raw.slice(0, 158).replace(/\s+\S*$/, "");
  return { title, description, ...pageSeo({ path: `/${params.desk}/reviews/${params.slug}/`, image: film.poster.src, type: "article" }) };
}

function creditRows(film: Film): { label: string; value: string }[] {
  const { director = [], cast = [], runtime_min = null } = film.credits ?? {};
  // The one-line summary usually names the director already. Name them once.
  const named = director.every((name) => film.logline.includes(name));
  return [
    { label: director.length > 1 ? "Directors" : "Director", value: named ? "" : director.join(", ") },
    { label: "Cast includes", value: cast.join(", ") },
    { label: "Running time", value: runtime_min ? `${runtime_min} minutes` : "" }
  ].filter((row) => row.value);
}

// Scored films a reader can move on to: same director first, then the same streaming service.
function relatedScored(film: Film): { heading: string; films: Film[] }[] {
  const scored = getAllFilms().filter((item) => item.bollymeter && item.slug !== film.slug);
  const best = (list: Film[]) => list.sort((a, b) => b.bollymeter!.score - a.bollymeter!.score).slice(0, 6);
  const directors = film.credits?.director ?? [];
  const byDirector = best(scored.filter((item) => item.credits?.director.some((name) => directors.includes(name))));
  const home = filmHome(film);
  const byHome = best(scored.filter((item) => home && filmHome(item) === home && !byDirector.includes(item)));
  return [
    { heading: "Scored Films by the Same Director", films: byDirector },
    { heading: `Scored Films on ${home}`, films: byHome }
  ].filter((row) => row.films.length > 0);
}

export default async function ReviewPage(props: { params: Promise<{ desk: string; slug: string }> }) {
  const params = await props.params;
  const film = getFilm(params.desk, params.slug);
  if (!film) {
    notFound();
  }

  const reviewPath = `/${film.canonical_industry}/reviews/${film.slug}/`;
  const deskLabel = getDesk(film.canonical_industry)?.label ?? film.canonical_industry;

  const credits = film.bollymeter ? [] : creditRows(film);
  const related = film.bollymeter ? [] : relatedScored(film);

  return (
    <DeskTint desk={film.canonical_industry} className="film-page">
      {(() => {
        const review = reviewJsonLd(film);
        return review ? <JsonLd data={review} /> : null;
      })()}
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Home", url: "/" },
          { name: film.canonical_industry, url: `/${film.canonical_industry}/` },
          { name: film.bollymeter ? `${film.title.value} review` : film.title.value, url: reviewPath }
        ])}
      />
      <FilmHero
        film={film}
        eyebrow={film.bollymeter ? "Review" : undefined}
        answer={
          film.bollymeter
            ? `${film.title.value} is a BollyAI ${film.bollymeter.score.toFixed(1)}/10${
                film.verdict.ladder_rung ? ` with a ${film.verdict.ladder_rung} trade verdict` : film.status === "live" ? " with a still-tracking trade verdict" : ""
              }. The score is a craft number, not a box-office cheer chant.`
            : film.status !== "live"
            ? `${filmFactLine(film) || `${film.title.value} has no US release date on file.`} BollyAI has not scored it.`
            : `${film.title.value} is still in its run. BollyAI is reading the room before scoring it, and the trade verdict stays open until the run ends.`
        }
      />
      <section className="content-sections">
        {film.bollymeter ? (
          <>
            <section className="panel">
              <h2>What BollyAI Thinks</h2>
              <p>
                BollyAI hasn&apos;t watched this. BollyAI has read everyone who has, then weighed public reception,
                critic consensus, and the trade run separately. The verdict says what the money did; the BollyMeter
                says how the film plays as cinema.
              </p>
              <BollyMeter score={film.bollymeter.score} basis={film.bollymeter.basis} />
            </section>
            <section className="panel">
              <h2>About the Film</h2>
              <p>{film.logline}</p>
            </section>
          </>
        ) : (
          <>
            <section className="panel">
              <h2>About the Film</h2>
              <p>{film.logline}</p>
              {credits.length > 0 && (
                <>
                  <dl className="watch-faq">
                    {credits.map(({ label, value }) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="desk-films__note desk-films__note--after">
                    From <a href={film.credits!.source_url}>Wikidata</a>, read {formatDate(film.credits!.fetched_at)}.
                  </p>
                </>
              )}
            </section>
            {related.map(({ heading, films }) => (
              <section className="panel" key={heading}>
                <h2>{heading}</h2>
                <div className="film-grid">
                  {films.map((item) => (
                    <FilmCard key={item.slug} film={item} type="review" />
                  ))}
                </div>
                {films.some((item) => filmHome(item)) && (
                  <p className="desk-films__note desk-films__note--after">Streaming names are the global services and can differ in India.</p>
                )}
              </section>
            ))}
            <section className="panel">
              <h2>Why There Is No Score</h2>
              <p>
                BollyAI prints a BollyMeter score only with a cited basis from published reviews. There is none on file
                for {film.title.value}, so this page gives facts and no opinion.
              </p>
            </section>
          </>
        )}
        <nav className="mesh-links" aria-label="Film page links">
          <a href={`/${film.canonical_industry}/box-office/${film.slug}/`}>{film.status === "live" ? "Live box-office tracker" : "Box-office page"}</a>
          <a href={`/${film.canonical_industry}/upcoming/${film.slug}/`}>Pre-release buildup</a>
          <a href="/box-office/">Latest verified weekly board</a>
          <a href={`/${film.canonical_industry}/`}>Back to {deskLabel}</a>
        </nav>
      </section>
    </DeskTint>
  );
}
