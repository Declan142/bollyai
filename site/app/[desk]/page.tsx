import { notFound } from "next/navigation";
import { AnswerBlock } from "../../components/AnswerBlock";
import { BollyMeterDial } from "../../components/BollyMeterDial";
import { DateModified } from "../../components/DateModified";
import { DeskTint } from "../../components/DeskTint";
import { FilmCard } from "../../components/FilmCard";
import { isPosterless } from "../../components/PosterImage";
import { DESK_SLUGS, getDesk } from "../../lib/desks";
import { filmHome, filmRelease, formatDate, getFilmsByDesk, getLatestModified } from "../../lib/data";
import { pageSeo } from "../../lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return DESK_SLUGS.map((desk) => ({ desk }));
}

export async function generateMetadata(props: { params: Promise<{ desk: string }> }) {
  const params = await props.params;
  const desk = getDesk(params.desk);
  if (!desk) return {};
  const title = `${desk.label} Movie Reviews, Box Office & Verdicts`;
  const description = desk.answer.slice(0, 158).replace(/\s+\S*$/, "");
  const canonicalPath = params.desk === "streaming" ? "/browse/" : `/${params.desk}/`;
  return { title, description, ...pageSeo({ path: canonicalPath }) };
}

export default async function DeskHub(props: { params: Promise<{ desk: string }> }) {
  const params = await props.params;
  const desk = getDesk(params.desk);
  if (!desk) {
    notFound();
  }

  const films = getFilmsByDesk(params.desk);
  const [lead, ...rest] = films;
  const leadRelease = lead && filmRelease(lead);

  return (
    <DeskTint desk={desk.slug} className="page-shell">
      <section className="section-head">
        <p className="eyebrow">{desk.industryName}</p>
        <h1>{desk.label}</h1>
        <AnswerBlock>{desk.answer}</AnswerBlock>
        <DateModified value={lead?.date_modified ?? getLatestModified()} />
      </section>

      {lead ? (
        <>
          <a
            className={isPosterless(lead.poster.src) ? "marquee-panel marquee-panel--type" : "marquee-panel"}
            href={`/${lead.canonical_industry}/reviews/${lead.slug}/`}
          >
            {!isPosterless(lead.poster.src) && (
              <img src={lead.poster.src} alt={lead.poster.alt} width="342" height="513" fetchPriority="high" loading="eager" />
            )}
            <span className="marquee-panel__copy">
              <h2>{lead.title.value}</h2>
              <span className="film-card__meta">
                {[
                  leadRelease && `${leadRelease.label} ${formatDate(leadRelease.date)}`,
                  filmHome(lead) && `streams on ${filmHome(lead)} (not India-specific)`
                ]
                  .filter(Boolean)
                  .join(", ")}
              </span>
              <span className="marquee-panel__line">{lead.logline}</span>
              {lead.verdict.ladder_rung && <span className="pill">{lead.verdict.ladder_rung}</span>}
            </span>
            {lead.bollymeter && (
              <span className="marquee-panel__score">
                <BollyMeterDial score={lead.bollymeter.score} size="hero" />
              </span>
            )}
          </a>
          {[
            { heading: "Scored films", list: rest.filter((film) => film.bollymeter) },
            { heading: "No score yet", list: rest.filter((film) => !film.bollymeter) }
          ].map(({ heading, list }) =>
            list.length > 0 ? (
              <section className="desk-films" key={heading}>
                <h2>{heading}</h2>
                {list.some((film) => filmHome(film)) && (
                  <p className="desk-films__note">Streaming names are the global services and can differ in India.</p>
                )}
                <div className="film-grid">
                  {list.map((film) => (
                    <FilmCard key={film.slug} film={film} type={film.box_office.totals.india_net_inr_cr.value && !film.bollymeter ? "box-office" : "review"} />
                  ))}
                </div>
              </section>
            ) : null
          )}
        </>
      ) : (
        <section className="panel">
          <h2>Desk warming up</h2>
          <p>This desk is live as a pillar; fixture films will appear here once the engine publishes them.</p>
        </section>
      )}
    </DeskTint>
  );
}
