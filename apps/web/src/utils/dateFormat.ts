/** Local calendar day as 'YYYY-MM-DD' (never UTC toISOString). */
export function localTodayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Display format for ISO 'YYYY-MM-DD' in en-PH, e.g. "Dec 19, 2026". */
export function formatDisplayDate(iso: string, fallback = 'Select date'): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return fallback;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y!, m! - 1, d!);
  if (dt.getFullYear() !== y || dt.getMonth() !== m! - 1 || dt.getDate() !== d) {
    return fallback;
  }
  return dt.toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
