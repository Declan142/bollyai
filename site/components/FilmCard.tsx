import type { Film } from "../lib/data";
import { filmHome, filmRelease, formatCrore, formatDate } from "../lib/data";
import { isPosterless } from "./PosterImage";

// FilmCard prints only what is on file: title, date, streaming home, score, rung, India nett.
// A missing fact has no row, and a film without a picture gets a card built from type alone.
export function FilmCard({ film, type }: { film: Film; type: "review" | "box-office" | "upcoming" }) {
  const href = `/${film.canonical_industry}/${type === "box-office" ? "box-office" : type === "review" ? "reviews" : "upcoming"}/${film.slug}/`;
  const total = film.box_office.totals.india_net_inr_cr.value;
  const home = filmHome(film);
  const release = filmRelease(film);
  const posterless = isPosterless(film.poster.src);

  return (
    <a href={href} className={posterless ? "film-card film-card--type" : "film-card"} data-desk={film.canonical_industry}>
      {!posterless && <img src={film.poster.src} alt={film.poster.alt} width="185" height="278" loading="lazy" />}
      <span className="film-card__body">
        <strong>{film.title.value}</strong>
        {release && (
          <span className="film-card__meta">
            {release.label} <time dateTime={release.date}>{formatDate(release.date)}</time>
          </span>
        )}
        {home && <span className="film-card__meta">Streams on {home}</span>}
        {total && <span className="film-card__meta">{formatCrore(total)} India nett</span>}
        {film.verdict.ladder_rung && <span className="film-card__meta">{film.verdict.ladder_rung}</span>}
      </span>
      {film.bollymeter && (
        <span className="film-card__score">
          {film.bollymeter.score.toFixed(1)}
          <small>/10 BollyMeter</small>
        </span>
      )}
    </a>
  );
}
