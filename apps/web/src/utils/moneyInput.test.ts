import { describe, expect, it } from 'vitest';
import {
  formatCentavosForInput,
  formatMoneyInput,
  parseMoneyToCentavos,
} from './moneyInput';

describe('formatCentavosForInput', () => {
  it.each([
    [0, '0'],
    [-0, '0'],
    [3000000, '30,000'],
    [123450, '1,234.50'],
    [123405, '1,234.05'],
    [-123450, '-1,234.50'],
    [-100000, '-1,000'],
    [50, '0.50'],
    [Number.NaN, '0'],
    [Number.POSITIVE_INFINITY, '0'],
  ])('formats %s centavos as %j', (centavos, expected) => {
    expect(formatCentavosForInput(centavos)).toBe(expected);
  });
});

describe('parseMoneyToCentavos', () => {
  it.each([
    ['0', undefined, 0],
    ['30,000', undefined, 3000000],
    ['1,234.50', undefined, 123450],
    ['1,234.5', undefined, 123450],
    ['1,234.05', undefined, 123405],
    ['10.', undefined, 1000],
    ['.5', undefined, 50],
    ['.50', undefined, 50],
    ['.0', undefined, 0],
    ['₱10,000', undefined, 1000000],
    ['₱ 1,234.50', undefined, 123450],
    ['php 250.25', undefined, 25025],
    ['PHP 1,200', undefined, 120000],
    ['', { emptyAsZero: true }, 0],
    ['   ', { emptyAsZero: true }, 0],
    ['-1,234.50', { allowNegative: true }, -123450],
    ['-₱500', { allowNegative: true }, -50000],
    ['-0', { allowNegative: true }, 0],
    ['-0.00', { allowNegative: true }, 0],
  ])('parses %j (%j) to %j centavos', (text, opts, expected) => {
    const parsed = parseMoneyToCentavos(text, opts);
    expect(parsed).toBe(expected);
    if (expected === 0) expect(Object.is(parsed, -0)).toBe(false);
  });

  it.each([
    ['', undefined],
    ['   ', undefined],
    ['.', undefined],
    ['-', { allowNegative: true }],
    ['-.', { allowNegative: true }],
    ['-5', undefined],
    ['-5', { allowNegative: false }],
    ['abc', undefined],
    ['12.345', undefined],
    ['12.34.56', undefined],
    ['₱', undefined],
  ])('rejects invalid input %j (%j) with null', (text, opts) => {
    expect(parseMoneyToCentavos(text, opts)).toBeNull();
  });
});

describe('formatMoneyInput', () => {
  it('inserts live thousands commas and updates end caret', () => {
    expect(formatMoneyInput('1000')).toEqual({ text: '1,000', caret: 5, valid: true });
    expect(formatMoneyInput('1000000.5')).toEqual({ text: '1,000,000.5', caret: 11, valid: true });
    expect(formatMoneyInput('')).toEqual({ text: '', caret: 0, valid: true });
    expect(formatMoneyInput('   ')).toEqual({ text: '', caret: 0, valid: true });
  });

  it('restores caret mid-string when commas shift', () => {
    // '123,456' -> user inserts '9' after '2' -> raw '1293,456' with caret 3
    expect(formatMoneyInput('1293,456', { caret: 3 })).toEqual({
      text: '1,293,456',
      caret: 4,
      valid: true,
    });
    // '1,234.50' -> user edits integer digit before decimal
    expect(formatMoneyInput('12,34.50', { caret: 2 })).toEqual({
      text: '1,234.50',
      caret: 3,
      valid: true,
    });
  });

  it('handles backspace across a comma by deleting the preceding digit', () => {
    expect(
      formatMoneyInput('12345', { prevValue: '12,345', caret: 2 }),
    ).toEqual({
      text: '1,345',
      caret: 1,
      valid: true,
    });

    // Forward delete at the comma position does not delete the preceding digit
    expect(
      formatMoneyInput('12345', {
        prevValue: '12,345',
        caret: 2,
        inputType: 'deleteContentForward',
      }),
    ).toEqual({
      text: '12,345',
      caret: 2,
      valid: true,
    });
  });

  it('normalizes pasted currency strings', () => {
    expect(formatMoneyInput('10,000.00')).toEqual({ text: '10,000.00', caret: 9, valid: true });
    expect(formatMoneyInput('₱10,000')).toEqual({ text: '10,000', caret: 6, valid: true });
    expect(formatMoneyInput('PHP 1,200.50')).toEqual({ text: '1,200.50', caret: 8, valid: true });
  });

  it.each([
    ['.', '.'],
    ['.0', '.0'],
    ['.50', '.50'],
    ['10.', '10.'],
    ['10.5', '10.5'],
  ])('preserves in-progress decimal %j as %j', (raw, expected) => {
    expect(formatMoneyInput(raw)).toMatchObject({ text: expected, valid: true });
  });

  it.each([
    ['00', undefined, '0'],
    ['007', undefined, '7'],
    ['00.50', undefined, '0.50'],
    ['-007', { allowNegative: true }, '-7'],
  ])('collapses redundant leading zeros %j -> %j', (raw, opts, expected) => {
    expect(formatMoneyInput(raw, opts)).toMatchObject({ text: expected, valid: true });
  });

  it.each([
    ['abc', undefined],
    ['-5', undefined],
    ['12.345', undefined],
    ['12.34.56', undefined],
  ])('passes invalid input %j through unchanged with valid: false', (raw, opts) => {
    expect(formatMoneyInput(raw, opts)).toEqual({
      text: raw,
      caret: raw.length,
      valid: false,
    });
  });
});
