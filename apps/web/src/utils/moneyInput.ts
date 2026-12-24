import { nextTick } from 'vue';

export interface FormatMoneyInputOptions {
  allowNegative?: boolean;
  caret?: number;
  prevValue?: string;
  inputType?: string;
}

export interface FormatMoneyInputResult {
  text: string;
  caret: number;
  valid: boolean;
}

export interface ParseMoneyOptions {
  allowNegative?: boolean;
  emptyAsZero?: boolean;
}

function addCommas(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function stripCurrencyAndSeparators(raw: string): string {
  const cleaned = raw.trim().replace(/,/g, '').replace(/\s+/g, '');
  if (/^-?(?:₱|php)/i.test(cleaned)) {
    return cleaned.replace(/^(-?)(?:₱|php)/i, '$1');
  }
  return cleaned;
}

function countSignificantChars(str: string, upTo: number): number {
  let count = 0;
  for (let i = 0; i < upTo && i < str.length; i += 1) {
    if (/[0-9.-]/.test(str[i]!)) count += 1;
  }
  return count;
}

function caretForSignificantCount(formatted: string, sigCount: number): number {
  if (sigCount <= 0) return 0;
  let count = 0;
  for (let i = 0; i < formatted.length; i += 1) {
    if (/[0-9.-]/.test(formatted[i]!)) {
      count += 1;
      if (count === sigCount) return i + 1;
    }
  }
  return formatted.length;
}

export function formatCentavosForInput(centavos: number): string {
  if (!Number.isFinite(centavos)) return '0';
  const truncated = Math.trunc(centavos);
  if (truncated === 0) return '0';
  const sign = truncated < 0 ? '-' : '';
  const abs = Math.abs(truncated);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const wholeFormatted = addCommas(String(whole));
  if (frac === 0) return `${sign}${wholeFormatted}`;
  return `${sign}${wholeFormatted}.${String(frac).padStart(2, '0')}`;
}

export function parseMoneyToCentavos(text: string, opts?: ParseMoneyOptions): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return opts?.emptyAsZero ? 0 : null;

  const normalized = stripCurrencyAndSeparators(trimmed);
  const allowNegative = opts?.allowNegative ?? false;
  const pattern = allowNegative
    ? /^-?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/
    : /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/;

  if (!pattern.test(normalized)) return null;

  const negative = normalized.startsWith('-');
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const whole = parseInt(wholePart === '' ? '0' : wholePart, 10);
  const frac = parseInt(fracPart.padEnd(2, '0') || '0', 10);
  const centavos = whole * 100 + frac;
  if (!Number.isSafeInteger(centavos)) return null;
  if (centavos === 0) return 0;
  return negative ? -centavos : centavos;
}

export function formatMoneyInput(
  raw: string,
  opts?: FormatMoneyInputOptions,
): FormatMoneyInputResult {
  let input = raw;
  let caret = opts?.caret ?? input.length;
  caret = Math.max(0, Math.min(caret, input.length));

  if (
    opts?.prevValue !== undefined &&
    opts.inputType !== 'deleteContentForward' &&
    opts.prevValue.length === input.length + 1 &&
    caret > 0 &&
    opts.prevValue[caret] === ',' &&
    opts.prevValue.slice(0, caret) + opts.prevValue.slice(caret + 1) === input
  ) {
    input = input.slice(0, caret - 1) + input.slice(caret);
    caret -= 1;
  }

  if (input.trim() === '') {
    return { text: '', caret: 0, valid: true };
  }

  const allowNegative = opts?.allowNegative ?? false;
  const cleaned = stripCurrencyAndSeparators(input);
  const typingPattern = allowNegative
    ? /^-?(?:\d*(?:\.\d{0,2})?)$/
    : /^(?:\d*(?:\.\d{0,2})?)$/;

  if (cleaned === '' || !typingPattern.test(cleaned)) {
    return { text: input, caret, valid: false };
  }

  const sigBeforeCaret = countSignificantChars(input, caret);
  const sign = cleaned.startsWith('-') ? '-' : '';
  const unsigned = sign ? cleaned.slice(1) : cleaned;
  const dotIndex = unsigned.indexOf('.');
  const hasDot = dotIndex !== -1;
  const intPart = hasDot ? unsigned.slice(0, dotIndex) : unsigned;
  const fracPart = hasDot ? unsigned.slice(dotIndex + 1) : '';

  let normalizedInt = intPart;
  if (normalizedInt.length > 1) {
    normalizedInt = normalizedInt.replace(/^0+/, '');
    if (normalizedInt === '') normalizedInt = '0';
  }

  const groupedInt = normalizedInt === '' ? '' : addCommas(normalizedInt);
  const text = `${sign}${groupedInt}${hasDot ? `.${fracPart}` : ''}`;
  const nextCaret = Math.max(0, Math.min(caretForSignificantCount(text, sigBeforeCaret), text.length));

  return { text, caret: nextCaret, valid: true };
}

export function applyMoneyInputEvent(
  e: Event,
  prevValue: string,
  opts?: { allowNegative?: boolean },
): string {
  const el = e.target as HTMLInputElement | null;
  if (!el) return prevValue;

  let caret: number;
  try {
    caret = el.selectionStart ?? el.value.length;
  } catch {
    caret = el.value.length;
  }

  const inputType = 'inputType' in e ? (e as InputEvent).inputType : undefined;
  const res = formatMoneyInput(el.value, {
    ...opts,
    caret,
    prevValue,
    inputType,
  });

  el.value = res.text;
  const restoreSelection = () => {
    try {
      if (typeof el.setSelectionRange === 'function') {
        el.setSelectionRange(res.caret, res.caret);
      }
    } catch {
    }
  };
  restoreSelection();
  void nextTick(() => {
    if (typeof document !== 'undefined' && document.activeElement === el) {
      restoreSelection();
    }
  });

  return res.text;
}
