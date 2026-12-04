// Calendar math for Greenlight, kept separate so it can be tested.

/** Jellystone corporate posting minimum: 4 posting days a week Apr–Oct, 2 a week Nov–Mar. */
export function weeklyMinimum(isoDate) {
  const m = Number(isoDate.slice(5, 7));
  return m >= 4 && m <= 10 ? 4 : 2;
}

/** "2026-12" → { year, month (1–12) }, falling back to the given default. */
export function parseMonth(value, fallback) {
  const m = /^(\d{4})-(\d{2})$/.exec(value ?? '');
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return { year: Number(m[1]), month: Number(m[2]) };
  return fallback;
}

const iso = (d) => d.toISOString().slice(0, 10);

/** Weeks (Sunday first) covering the month, each a list of 7 ISO dates. */
export function monthWeeks(year, month) {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const start = new Date(first);
  start.setUTCDate(1 - first.getUTCDay());
  const last = new Date(Date.UTC(year, month, 0));
  const weeks = [];
  const d = new Date(start);
  while (d <= last || weeks.length === 0 || d.getUTCDay() !== 0) {
    if (d.getUTCDay() === 0) weeks.push([]);
    weeks[weeks.length - 1].push(iso(d));
    d.setUTCDate(d.getUTCDate() + 1);
    if (d > last && d.getUTCDay() === 0) break;
  }
  return weeks;
}

export function shiftMonth(year, month, by) {
  const d = new Date(Date.UTC(year, month - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** How many distinct days in the week have a post scheduled, and whether that meets the minimum. */
export function weekCheck(week, items) {
  const days = new Set(items.filter((i) => i.post_on && week.includes(i.post_on)).map((i) => i.post_on));
  const need = weeklyMinimum(week[3]); // judge the week by its middle day
  return { have: days.size, need, ok: days.size >= need };
}
