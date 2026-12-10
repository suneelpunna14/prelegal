/** Dates as the documents use them: YYYY-MM-DD strings, shown as e.g. "December 8, 2026". */

/** Earliest and latest years accepted for dates (also in backend/app/drafting.py). */
export const MIN_YEAR = 1900;
export const MAX_YEAR = 2199;

/**
 * True for a real calendar date written as YYYY-MM-DD within MIN_YEAR..MAX_YEAR.
 * Browsers' date inputs accept 5- and 6-digit years, and `Date` silently rolls
 * over impossible days such as February 30, so both are rejected here.
 */
export function isValidIsoDate(isoDate: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    year >= MIN_YEAR &&
    year <= MAX_YEAR &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Formats an ISO date (YYYY-MM-DD) as e.g. "December 8, 2026", independent of time
 * zone. Returns "" for anything that is not a valid date, so callers fall back to
 * the template placeholder instead of printing "Invalid Date".
 */
export function formatDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return "";
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Today's date in the browser's local time zone, as YYYY-MM-DD. */
export function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
