import { indiaAnswer, seasonFacts } from "./availability";
import type { Film } from "./data";
import { filmRelease, formatDate } from "./data";
import type { Series, SeriesSeason, EpisodeReview } from "./series";
import type { Ending } from "./endings";
import type { Prediction } from "./predictions";
import type { Explainer } from "./explainers";

const siteUrl = "https://bollyai.in";

export function breadcrumbJsonLd(items: Array<{ name: string; url: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${siteUrl}${item.url}`
    }))
  };
}

// Same date and country as the page shows. No labelled date on the page, none here.
export function releaseSchema(release: { date: string; where: string } | null) {
  if (!release) return {};
  return {
    datePublished: release.date,
    releasedEvent: {
      "@type": "PublicationEvent",
      startDate: release.date,
      location: { "@type": "Country", name: release.where === "the US" ? "United States" : release.where }
    }
  };
}

export function reviewJsonLd(film: Film) {
  // No Review schema without a real BollyMeter score: a tracking-only film has no review to mark up.
  if (!film.bollymeter) {
    return null;
  }
  const verdictPhrase = film.verdict.ladder_rung ?? "still-tracking";
  return {
    "@context": "https://schema.org",
    "@type": "Review",
    name: `${film.title.value} review: BollyAI verdict`,
    dateModified: film.date_modified,
    author: {
      "@type": "Organization",
      name: "BollyAI",
      url: siteUrl
    },
    publisher: {
      "@type": "Organization",
      name: "BollyAI",
      url: siteUrl
    },
    itemReviewed: {
      "@type": "Movie",
      name: film.title.value,
      ...releaseSchema(filmRelease(film)),
      identifier: film.qid.value,
      sameAs: `https://www.wikidata.org/wiki/${film.qid.value}`
    },
    reviewRating: {
      "@type": "Rating",
      ratingValue: film.bollymeter.score.toFixed(1),
      bestRating: "10",
      worstRating: "0"
    },
    reviewBody: `${film.title.value} is a BollyAI ${film.bollymeter.score.toFixed(1)}/10 with a ${verdictPhrase} trade verdict.`
  };
}

export function trackerFaqJsonLd(film: Film) {
  const total = film.box_office.totals.india_net_inr_cr?.value ?? null;
  const ww = film.box_office.totals.worldwide_gross_inr_cr?.value ?? null;
  const range = total
    ? `Rs ${total.low.toFixed(1)}-${total.high.toFixed(1)} cr`
    : ww
      ? `Rs ${ww.low.toFixed(1)}-${ww.high.toFixed(1)} cr worldwide gross (India nett not yet pair-verified)`
      : "not yet verified across independent sources";

  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: `What is ${film.title.value}'s India nett box office?`,
        acceptedAnswer: {
          "@type": "Answer",
          text: `${film.title.value} is tracked at ${range} India nett as of ${formatDate(film.box_office.totals.as_of)}.`
        }
      },
      {
        "@type": "Question",
        name: `Is ${film.title.value} a hit or flop?`,
        acceptedAnswer: {
          "@type": "Answer",
          text: film.verdict.ladder_rung
            ? `${film.title.value} is currently marked ${film.verdict.ladder_rung}${film.verdict.tracking ? " while tracking continues" : ""}.`
            : film.status === "live"
              ? `${film.title.value} is still tracking. BollyAI never finalises a verdict mid-run.`
              : `BollyAI has not given ${film.title.value} a trade verdict yet.`
        }
      }
    ]
  };
}

// Visible-FAQ + FAQPage schema for a series hub, built ONLY from real fields
// (renewal note/state, platform, season count, peak verdict). Targets the highest-
// volume Indian-OTT query shapes: "will there be a season N", "release date",
// "where to watch", "is it worth watching". No fabricated dates/numbers.
export function seriesFaq(series: Series, peak: SeriesSeason | undefined): Array<{ q: string; a: string }> {
  const t = series.title.value;
  const faq: Array<{ q: string; a: string }> = [];

  // Renewal / next-season - straight from the sourced renewal note.
  const nextSeasonQ =
    series.renewal.state === "ended" || series.renewal.state === "final-season"
      ? `Will there be another season of ${t}?`
      : `When is ${t}'s next season releasing?`;
  faq.push({ q: nextSeasonQ, a: `${series.renewal.note} (Source: ${series.renewal.source}.)` });

  // Where to watch.
  faq.push({
    q: `Where can I watch ${t} in India?`,
    a: indiaAnswer(series)
  });

  // How many seasons. Only a complete season set may be stated as the length of the show.
  faq.push({ q: `How many seasons of ${t} are there?`, a: seasonFacts(series).sentence });

  // Worth watching - peak verdict, honestly framed when unscored.
  faq.push({
    q: `Is ${t} worth watching?`,
    a: peak?.verdict
      ? `BollyAI rates ${t} a ${peak.verdict}${
          peak.bollymeter ? ` at BollyMeter ${peak.bollymeter.score.toFixed(1)}/10` : ""
        }${peak.number ? ` (Season ${peak.number}, its strongest)` : ""}.`
      : `BollyAI has not given ${t} a verdict yet.`
  });

  return faq;
}

export function seriesFaqJsonLd(faq: Array<{ q: string; a: string }>) {
  if (faq.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a }
    }))
  };
}

export function seriesJsonLd(series: Series) {
  return {
    "@context": "https://schema.org",
    "@type": "TVSeries",
    name: series.title.value,
    inLanguage: series.original_language.value,
    countryOfOrigin: series.origin,
    // Partial coverage must not be published as the season count of the show.
    ...(seasonFacts(series).complete ? { numberOfSeasons: series.seasons.length } : {}),
    ...(series.qid ? { sameAs: `https://www.wikidata.org/wiki/${series.qid.value}` } : {}),
    url: `${siteUrl}/series/${series.slug}/`
  };
}

// Review schema ONLY when there's a real BollyMeter score; never AggregateRating (single critic).
export function seasonReviewJsonLd(series: Series, season: SeriesSeason) {
  if (!season.bollymeter) return null;
  return {
    "@context": "https://schema.org",
    "@type": "Review",
    name: `${series.title.value} Season ${season.number} review: BollyAI verdict`,
    dateModified: series.date_modified,
    author: { "@type": "Organization", name: "BollyAI", url: siteUrl },
    publisher: { "@type": "Organization", name: "BollyAI", url: siteUrl },
    itemReviewed: {
      "@type": "TVSeason",
      name: `${series.title.value} Season ${season.number}`,
      seasonNumber: season.number,
      numberOfEpisodes: season.episodes,
      partOfSeries: { "@type": "TVSeries", name: series.title.value, url: `${siteUrl}/series/${series.slug}/` }
    },
    reviewRating: {
      "@type": "Rating",
      ratingValue: season.bollymeter.score.toFixed(1),
      bestRating: "10",
      worstRating: "0"
    },
    reviewBody: `${series.title.value} Season ${season.number} is a BollyAI ${season.bollymeter.score.toFixed(1)}/10${season.verdict ? `, ${season.verdict}` : ""}.`
  };
}

// TVEpisode + Review per standout episode. Review block only when a per-episode
// BollyMeter exists (same rule as season/film - never mark up an unscored hour).
export function episodeReviewsJsonLd(series: Series, season: SeriesSeason) {
  const eps = season.episode_reviews ?? [];
  if (eps.length === 0) return null;
  return eps.map((ep: EpisodeReview) => {
    const episode: Record<string, unknown> = {
      "@type": "TVEpisode",
      name: ep.title,
      episodeNumber: ep.number,
      ...(ep.air_date ? { datePublished: ep.air_date } : {}),
      partOfSeason: {
        "@type": "TVSeason",
        seasonNumber: season.number,
        partOfSeries: { "@type": "TVSeries", name: series.title.value, url: `${siteUrl}/series/${series.slug}/` }
      }
    };
    if (ep.bollymeter != null) {
      episode.review = {
        "@type": "Review",
        author: { "@type": "Organization", name: "BollyAI", url: siteUrl },
        publisher: { "@type": "Organization", name: "BollyAI", url: siteUrl },
        reviewRating: {
          "@type": "Rating",
          ratingValue: ep.bollymeter.toFixed(1),
          bestRating: "10",
          worstRating: "0"
        },
        reviewBody: ep.spoiler_free
      };
    }
    return { "@context": "https://schema.org", ...episode };
  });
}

// ItemList for a curated watch list - the AEO-friendly shape for "best X to watch".
export function watchListJsonLd(list: {
  slug: string;
  title: string;
  intro: string;
  updated: string;
  picks: Array<{ title: string; one_line: string }>;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: list.title,
    description: list.intro,
    dateModified: list.updated,
    url: `${siteUrl}/watch/${list.slug}/`,
    numberOfItems: list.picks.length,
    itemListOrder: "https://schema.org/ItemListOrderAscending",
    itemListElement: list.picks.map((p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: p.title,
      description: p.one_line
    }))
  };
}

export function watchListFaqJsonLd(list: { faq?: Array<{ q: string; a: string }> }) {
  if (!list.faq || list.faq.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: list.faq.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a }
    }))
  };
}

// "Ending Explained" page = an Article about the show's finale (cites its sources),
// plus an optional FAQPage from the lingering questions. Article (not Review) because
// this is explanatory, not a rated verdict.
export function endingArticleJsonLd(series: Series, ending: Ending) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${series.title.value} Ending Explained`,
    description: ending.hook,
    dateModified: ending.date_modified,
    author: { "@type": "Organization", name: "BollyAI", url: siteUrl },
    publisher: { "@type": "Organization", name: "BollyAI", url: siteUrl },
    mainEntityOfPage: `${siteUrl}/series/${series.slug}/ending-explained/`,
    about: {
      "@type": "TVSeries",
      name: series.title.value,
      ...(series.qid ? { sameAs: `https://www.wikidata.org/wiki/${series.qid.value}` } : {})
    },
    citation: ending.sources.map((s) => s.url)
  };
}

export function endingFaqJsonLd(ending: Ending) {
  const qa = ending.lingering_questions ?? [];
  if (qa.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: qa.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a }
    }))
  };
}

// "Finale Predictions" page = an Article with speculation clearly attributed as BollyAI analysis.
// Same Article shape as endingArticleJsonLd, but URL and description differ.
export function predictionArticleJsonLd(series: Series, prediction: Prediction) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${series.title.value} Season ${prediction.season_number} Finale Predictions`,
    description: prediction.hook,
    dateModified: prediction.date_modified,
    author: { "@type": "Organization", name: "BollyAI", url: siteUrl },
    publisher: { "@type": "Organization", name: "BollyAI", url: siteUrl },
    mainEntityOfPage: `${siteUrl}/series/${series.slug}/finale-predictions/`,
    about: {
      "@type": "TVSeries",
      name: series.title.value,
      ...(series.qid ? { sameAs: `https://www.wikidata.org/wiki/${series.qid.value}` } : {})
    },
    citation: prediction.sources.map((s) => s.url)
  };
}

export function predictionFaqJsonLd(prediction: Prediction) {
  const qa = prediction.lingering_questions ?? [];
  if (qa.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: qa.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a }
    }))
  };
}

// "Explainer" page = an Article about FROM lore, character arcs, or fan theories.
// Article (not Review) - explanatory/analytical, not a rated verdict. Never AggregateRating.
export function explainerArticleJsonLd(series: Series, explainer: Explainer) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: explainer.title,
    description: explainer.hook,
    dateModified: explainer.date_modified,
    author: { "@type": "Organization", name: "BollyAI", url: siteUrl },
    publisher: { "@type": "Organization", name: "BollyAI", url: siteUrl },
    mainEntityOfPage: `${siteUrl}/series/${series.slug}/explainer/${explainer.topic}/`,
    about: {
      "@type": "TVSeries",
      name: series.title.value,
      ...(series.qid ? { sameAs: `https://www.wikidata.org/wiki/${series.qid.value}` } : {})
    },
    citation: explainer.sources.map((s) => s.url)
  };
}

export function explainerFaqJsonLd(explainer: Explainer) {
  if (explainer.faq.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: explainer.faq.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a }
    }))
  };
}

// Founder identity - single Person entity reused as Organization.founder and as the
// author the whole site signs under. sameAs chain anchors the E-E-A-T entity.
export const FOUNDER = {
  "@type": "Person",
  "@id": `${siteUrl}/#aditya`,
  name: "Aditya Sharma",
  jobTitle: "Founder & Editor",
  url: "https://x.com/aditya14",
  sameAs: [
    "https://twitter.com/aditya14",
    "https://x.com/aditya14",
    "https://github.com/Declan142",
    "https://www.linkedin.com/in/aditya-sharma-119ab4324/"
  ]
} as const;

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteUrl}/#org`,
    name: "BollyAI",
    url: siteUrl,
    description:
      "Western entertainment answer engine: verdicts, live box-office trackers, OTT release answers, and ending explainers.",
    founder: FOUNDER,
    sameAs: ["https://x.com/aditya14"]
  };
}

export function webSiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "BollyAI",
    url: siteUrl,
    potentialAction: {
      "@type": "SearchAction",
      target: `${siteUrl}/search/?q={search_term_string}`,
      "query-input": "required name=search_term_string"
    }
  };
}
