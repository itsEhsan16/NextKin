import type { MailDateParts } from './types';

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
] as const;

const MONTH =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
const YEAR = '(?:,?\\s+(\\d{4}))?';
const TIME = '(?:,?\\s*(?:at|@|from)?\\s*(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)?)?';

/** "December 8, 2026 at 2:30 pm", "Dec 8th at 14:00" */
const MONTH_FIRST = new RegExp(`\\b${MONTH}\\s+${DAY}${YEAR}${TIME}`, 'gi');
/** "8 December 2026 at 14:00", "8th of Dec" */
const DAY_FIRST = new RegExp(`\\b${DAY}\\s+(?:of\\s+)?${MONTH}${YEAR}${TIME}`, 'gi');
/** "2026-12-08 14:00" */
const ISO = /\b(\d{4})-(\d{2})-(\d{2})(?:[ t](\d{2}):(\d{2}))?/gi;

const monthIndex = (name: string): number =>
  MONTHS.indexOf(name.slice(0, 3).toLowerCase() as (typeof MONTHS)[number]) + 1;

function clock(hourText?: string, minuteText?: string, meridiem?: string) {
  if (hourText === undefined) return {};
  let hour = Number(hourText);
  const minute = minuteText === undefined ? 0 : Number(minuteText);
  const half = meridiem?.toLowerCase().replace(/\./g, '');
  // A bare number with no colon and no am/pm is as likely a day count as a time: leave it out.
  if (!half && minuteText === undefined) return {};
  if (half === 'pm' && hour < 12) hour += 12;
  if (half === 'am' && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return {};
  return { hour, minute };
}

const key = (parts: Pick<MailDateParts, 'year' | 'month' | 'day'>): number =>
  parts.year * 10_000 + parts.month * 100 + parts.day;

/**
 * The first day the email names on or after the day it arrived, with the time when it gives one.
 * A day without a year takes the year it arrived in, or the next when that month has passed
 * ("Jan 6" in a December email). Best effort: the candidate sees and can change it before saving.
 */
export function extractInterviewDate(text: string, receivedAt: string): MailDateParts | undefined {
  const received = {
    year: Number(receivedAt.slice(0, 4)),
    month: Number(receivedAt.slice(5, 7)),
    day: Number(receivedAt.slice(8, 10)),
  };
  const found: { index: number; parts: MailDateParts }[] = [];
  const add = (
    index: number,
    month: number,
    day: number,
    year: string | undefined,
    time: object,
  ) => {
    if (month < 1 || day < 1 || day > 31) return;
    // Only a month well behind is next year's: "Nov 20" in a December email is a past date.
    const guessed = year
      ? Number(year)
      : received.month - month >= 6
        ? received.year + 1
        : received.year;
    found.push({ index, parts: { year: guessed, month, day, ...time } });
  };

  for (const m of text.matchAll(MONTH_FIRST)) {
    add(m.index, monthIndex(m[1] ?? ''), Number(m[2]), m[3], clock(m[4], m[5], m[6]));
  }
  for (const m of text.matchAll(DAY_FIRST)) {
    add(m.index, monthIndex(m[2] ?? ''), Number(m[1]), m[3], clock(m[4], m[5], m[6]));
  }
  for (const m of text.matchAll(ISO)) {
    add(m.index, Number(m[2]), Number(m[3]), m[1], clock(m[4], m[5], m[4] ? 'h24' : undefined));
  }

  return found
    .filter(({ parts }) => key(parts) >= key(received))
    .sort((a, b) => a.index - b.index)[0]?.parts;
}
