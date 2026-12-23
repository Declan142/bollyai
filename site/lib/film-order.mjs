// Order of films on a desk page. The first film becomes the "Lead verdict", so a film with a
// BollyMeter score always comes before one without, whatever its run status or edit time.
// After that: live runs, then the bigger verified gross, then the newest release, which is the date
// the reader sees on each card.
function filmRank(film) {
  const live = film.status === "live" ? 1_000_000 : 0;
  const ww = film.box_office.totals.worldwide_gross_inr_cr?.value?.high ?? 0;
  const net = film.box_office.totals.india_net_inr_cr?.value?.high ?? 0;
  return live + Math.max(ww, net);
}

export function compareFilms(a, b) {
  const scored = Number(Boolean(b.bollymeter)) - Number(Boolean(a.bollymeter));
  const released = (film) => film.release_date?.value ?? "";
  return scored || filmRank(b) - filmRank(a) || released(b).localeCompare(released(a)) || b.date_modified.localeCompare(a.date_modified);
}
