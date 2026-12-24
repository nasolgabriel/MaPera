import { formatLocalDate } from '../domain/dates';

export const WEEKDAYS: readonly string[] = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const FMT_DISPLAY_DATE = new Intl.DateTimeFormat('en-PH', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const FMT_SHORT_DATE = new Intl.DateTimeFormat('en-PH', {
  month: 'short',
  day: 'numeric',
});
const FMT_LONG_DATE = new Intl.DateTimeFormat('en-PH', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});
const FMT_MONTH_DAY_LONG = new Intl.DateTimeFormat('en-PH', {
  month: 'long',
  day: 'numeric',
});
const FMT_WEEKDAY_SHORT = new Intl.DateTimeFormat('en-PH', { weekday: 'short' });
const FMT_MONTH_LONG = new Intl.DateTimeFormat('en-PH', { month: 'long' });
const FMT_MONTH_SHORT = new Intl.DateTimeFormat('en-PH', { month: 'short' });
const FMT_MONTH_LONG_YEAR = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric' });
const FMT_MONTH_SHORT_YEAR = new Intl.DateTimeFormat('en-PH', { month: 'short', year: 'numeric' });
const FMT_DAY_ARIA = new Intl.DateTimeFormat('en-PH', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});

function parseYearMonth(ym: string): Date {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  return new Date(y, m - 1, 1);
}

export function localTodayISO(): string {
  return formatLocalDate(new Date());
}

export function isValidIsoDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function formatDisplayDate(iso: string, fallback = 'Select date'): string {
  if (!isValidIsoDate(iso)) return fallback;
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return FMT_DISPLAY_DATE.format(new Date(y, m - 1, d));
}

export function formatShortDate(iso: string): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return FMT_SHORT_DATE.format(new Date(y, m - 1, d));
}

export function formatLongDate(iso: string): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return FMT_LONG_DATE.format(new Date(y, m - 1, d));
}

export function formatMonthDayLong(iso: string): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return FMT_MONTH_DAY_LONG.format(new Date(y, m - 1, d));
}

export function formatWeekdayShort(iso: string): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return FMT_WEEKDAY_SHORT.format(new Date(y, m - 1, d));
}

export function formatDayAriaLabel(iso: string): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return FMT_DAY_ARIA.format(new Date(y, m - 1, d));
}

export function formatMonthLong(ym: string): string {
  return FMT_MONTH_LONG.format(parseYearMonth(ym));
}

export function formatMonthShort(ym: string): string {
  return FMT_MONTH_SHORT.format(parseYearMonth(ym));
}

export function formatMonthLongYear(ym: string): string {
  return FMT_MONTH_LONG_YEAR.format(parseYearMonth(ym));
}

export function formatMonthShortYear(ym: string): string {
  return FMT_MONTH_SHORT_YEAR.format(parseYearMonth(ym));
}

export function ordinal(day: number): string {
  const mod = day % 100;
  if (mod >= 11 && mod <= 13) return `${day}th`;
  const last = day % 10;
  return `${day}${last === 1 ? 'st' : last === 2 ? 'nd' : last === 3 ? 'rd' : 'th'}`;
}
