import type { Film } from "../lib/data";
import { budgetDisplay, filmHome, filmRelease, formatCrore, formatDate } from "../lib/data";
import { languageName } from "../lib/series";
import { BollyMeterDial } from "./BollyMeterDial";
import { DateModified } from "./DateModified";
import { isPosterless } from "./PosterImage";
import { VerdictMeter } from "./VerdictMeter";
import styles from "./FilmHero.module.css";

// FilmHero - elevated to the series TitleHero bar (capstone 2026-06-16). Same dark-cinema stage,
// adapted to film fields: BollyMeter dial + India-net box-office figure (trade-estimate framed,
// honesty fence #7) + the box-office verdict ladder. Props unchanged so the [desk] review /
// box-office / upcoming routes consume it without edits. Component-scoped CSS, no globals touched.
export function FilmHero({
  film,
  eyebrow,
  answer,
  showMeter = true
}: {
  film: Film;
  eyebrow?: string;
  answer: string;
  showMeter?: boolean;
}) {
  const indiaNet = film.box_office.totals.india_net_inr_cr?.value ?? null;
  const hasBo = indiaNet != null;
  const budget = film.budget?.first_party === true ? budgetDisplay(film) : null;
  const posterless = isPosterless(film.poster.src);
  const home = filmHome(film);
  const release = filmRelease(film);
  // A page with neither a score nor a trade rung holds facts only, and must not be billed as a verdict.
  const judged = film.bollymeter !== null || film.verdict.ladder_rung !== null;
  // The ladder is drawn only when it can say something: a rung on file, or a run still open.
  const showLadder = film.verdict.ladder_rung !== null || film.status === "live";

  return (
    <section className={styles.hero} data-desk={film.canonical_industry} aria-label={`${film.title.value} ${judged ? "verdict" : "film facts"}`}>
      <div className={styles.ambient} aria-hidden="true">
        {!posterless && <img src={film.poster.src} alt="" decoding="async" loading="eager" />}
      </div>
      <div className={styles.scrim} aria-hidden="true" />

      <div className={styles.inner}>
        <div className={`${styles.body} reveal`}>
          <span className={styles.masthead}>
            <span className={styles.brand}>BollyAI</span>
            <span className={styles.sep} aria-hidden="true">/</span>
            <span>{judged ? "The Verdict" : "Film facts"}</span>
            {judged && (
              <time className={styles.date} dateTime={film.date_modified}>
                {formatDate(film.date_modified)}
              </time>
            )}
          </span>

          {eyebrow && <span className={styles.eyebrow}>{eyebrow}</span>}

          <h1 className={styles.title}>{film.title.value}</h1>

          <p className={styles.answer}>{answer}</p>

          {(showMeter && film.bollymeter) || hasBo ? (
            <div className={styles.cluster}>
              {showMeter && film.bollymeter && (
                <div className={styles.dialWrap}>
                  <BollyMeterDial score={film.bollymeter.score} size="hero" showLabel={false} />
                  <span className={styles.dialCaption}>BollyMeter</span>
                </div>
              )}
              {hasBo && (
                <div className={styles.figure}>
                  <span className={styles.figureValue}>{formatCrore(indiaNet)}</span>
                  <span className={styles.figureLabel}>India net</span>
                  <span className={styles.figureMeta}>
                    trade estimate · as of {formatDate(film.box_office.totals.as_of)}
                  </span>
                </div>
              )}
            </div>
          ) : null}

          {showLadder && (
            <div className={styles.meterRow}>
              <VerdictMeter rung={film.verdict.ladder_rung} tracking={film.verdict.tracking} compact />
            </div>
          )}

          {!posterless && (
            <div className={styles.facts}>
              {release && <span>{release.label} {formatDate(release.date)}</span>}
              <span>{languageName(film.original_language.value)}</span>
              {budget && <span>Budget {budget}</span>}
            </div>
          )}

          {(judged || hasBo) && (
            <ul className={styles.honesty} aria-label="Why you can trust this">
              <li>Disclosed AI critic</li>
              {hasBo && <li>Cited box office</li>}
              <li>No fake ratings</li>
            </ul>
          )}

          <DateModified value={film.date_modified} />
        </div>

        {posterless ? (
          <dl className={styles.sheet}>
            {release && (
              <div>
                <dt>{release.label}</dt>
                <dd>{formatDate(release.date)}</dd>
              </div>
            )}
            {home && (
              <div>
                <dt>Streams on</dt>
                <dd>{home}</dd>
                <dd className={styles.sheetNote}>Not India-specific</dd>
              </div>
            )}
            <div>
              <dt>BollyMeter</dt>
              <dd>{film.bollymeter ? `${film.bollymeter.score.toFixed(1)}/10` : "No score yet"}</dd>
            </div>
            <div>
              <dt>Language</dt>
              <dd>{languageName(film.original_language.value)}</dd>
            </div>
            {budget && (
              <div>
                <dt>Budget</dt>
                <dd>{budget}</dd>
              </div>
            )}
          </dl>
        ) : (
        <div className={styles.art}>
          <span className={styles.frame}>
            <img
              src={film.poster.src}
              alt={film.poster.alt}
              width={342}
              height={513}
              fetchPriority="high"
              loading="eager"
              decoding="async"
            />
          </span>
          {!film.bollymeter && film.verdict.ladder_rung && (
            <span className={`${styles.stamp} verdict-stamp`} data-rung={film.verdict.ladder_rung}>
              {film.verdict.ladder_rung}
            </span>
          )}
        </div>
        )}
      </div>
    </section>
  );
}
