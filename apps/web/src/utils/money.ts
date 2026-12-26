const PHP_CURRENCY = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
const NUM_INT = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 });
const NUM_2DEC = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NUM_TRIMMED = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const NUM_RAW = new Intl.NumberFormat('en-PH');

/** Locale PHP currency with 2 decimals, e.g. `125050` -> `"₱1,250.50"`. */
export function formatPesoCurrency(centavos: number): string {
  return PHP_CURRENCY.format(centavos / 100);
}

/** Spaced symbol, omitting `.00` on whole pesos, e.g. `125000` -> `"₱ 1,250"`, `-125050` -> `"−₱ 1,250.50"`. */
export function formatPesoSpaced(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  const abs = Math.abs(centavos);
  return `${sign}₱ ${(abs % 100 === 0 ? NUM_INT : NUM_2DEC).format(abs / 100)}`;
}

/** Tight symbol, omitting `.00` on whole pesos, e.g. `125000` -> `"₱1,250"`, `125050` -> `"₱1,250.50"`. */
export function formatPesoCompact(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  const abs = Math.abs(centavos);
  return `${sign}₱${(abs % 100 === 0 ? NUM_INT : NUM_2DEC).format(abs / 100)}`;
}

/** Tight symbol, trimming trailing decimal zeros, e.g. `125050` -> `"₱1,250.5"`. */
export function formatPesoTrimmed(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  return `${sign}₱${NUM_TRIMMED.format(Math.abs(centavos) / 100)}`;
}

/** Spaced symbol rounded to nearest peso, e.g. `125060` -> `"₱ 1,251"`. */
export function formatPesoRounded(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  return `${sign}₱ ${NUM_INT.format(Math.round(Math.abs(centavos) / 100))}`;
}

/** Spaced symbol floored toward zero, e.g. `125099` -> `"₱ 1,250"`. */
export function formatPesoFloored(centavos: number): string {
  const sign = centavos < 0 ? '−' : '';
  return `${sign}₱ ${NUM_INT.format(Math.floor(Math.abs(centavos) / 100))}`;
}

/** Plain integer peso digits without symbol, e.g. `125000` -> `"1,250"`. */
export function formatWholePesos(centavos: number): string {
  return NUM_INT.format(Math.round(centavos / 100));
}

/** Plain 2-decimal peso digits without symbol, e.g. `125000` -> `"1,250.00"`. */
export function formatPesos2Dec(centavos: number): string {
  return NUM_2DEC.format(centavos / 100);
}

/** Tight symbol with default locale fraction digits, e.g. `125025` -> `"₱1,250.25"`. */
export function formatPesoRaw(centavos: number): string {
  return `₱${NUM_RAW.format(centavos / 100)}`;
}

/** Compact `k` notation above ₱1,000, e.g. `1250000` -> `"₱12.5k"`, `45000` -> `"₱450"`. */
export function formatPesoShort(centavos: number): string {
  const pesos = Math.abs(centavos) / 100;
  if (pesos >= 1000) {
    const k = pesos / 1000;
    return `₱${k.toFixed(k % 1 === 0 ? 0 : 1)}k`;
  }
  return `₱${Math.round(pesos)}`;
}

/** Exact milestone label, e.g. `1000000` -> `"₱10k"`. */
export function formatMilestone(centavos: number): string {
  const pesos = centavos / 100;
  return pesos >= 1000 ? `₱${pesos / 1000}k` : `₱${pesos}`;
}

/** Month-over-month percentage badge label, e.g. `12.4` -> `"▲ 12% vs last month"`. */
export function formatMomChange(pct: number | null): string {
  if (pct === null) return '—';
  const rounded = Math.round(pct);
  if (rounded === 0) return 'flat vs last month';
  const arrow = rounded > 0 ? '▲' : '▼';
  return `${arrow} ${Math.abs(rounded)}% vs last month`;
}
