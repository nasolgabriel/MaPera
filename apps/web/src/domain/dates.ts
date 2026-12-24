export function monthOf(isoDate: string): string {
  return isoDate.slice(0, 7);
}

export function monthIndex(month: string): number {
  return Number(month.slice(0, 4)) * 12 + (Number(month.slice(5, 7)) - 1);
}

export function monthsBetween(fromMonth: string, toMonth: string): number {
  return monthIndex(toMonth) - monthIndex(fromMonth);
}

export function shiftMonth(month: string, delta: number): string {
  const idx = monthIndex(month) + delta;
  const year = Math.floor(idx / 12);
  const m = ((idx % 12) + 12) % 12;
  return `${String(year).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}`;
}

export function daysInMonth(month: string): number {
  return new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
}

export function formatMonthDay(month: string, day: number): string {
  return `${month}-${String(day).padStart(2, '0')}`;
}

export function formatLocalDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function earliestMonth(transactions: ReadonlyArray<{ date: string }>): string | null {
  let earliest: string | null = null;
  for (const t of transactions) {
    const m = t.date.slice(0, 7);
    if (earliest === null || m < earliest) earliest = m;
  }
  return earliest;
}
