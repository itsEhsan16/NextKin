/**
 * The profile keeps days (YYYY-MM-DD); the month picker reads months (YYYY-MM). A day becomes its
 * month, and a month becomes its first day, so a role saved unchanged keeps its month.
 */
export const toMonth = (day: string | undefined | null): string | null =>
  day && /^\d{4}-\d{2}/.test(day) ? day.slice(0, 7) : null;

export const toDay = (month: string | null): string | null => (month ? `${month}-01` : null);

/** The stored day when its month was left as it was, so saving another field moves no date. */
export const keepDay = (stored: string | undefined, month: string | null): string | null =>
  stored && toMonth(stored) === month ? stored : toDay(month);
