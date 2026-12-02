import { expect, it } from 'vitest';
import { displayBudget, parseBudget } from './proposals';

it('converts only exact decimal amounts in the currency’s minor units', () => {
  expect(parseBudget('1.01', 'DKK')).toBe(101);
  expect(parseBudget('0', 'DKK')).toBe(0);
  expect(parseBudget('12.3', 'DKK')).toBe(1230);
  expect(parseBudget('5', 'JPY')).toBe(5);
  expect(parseBudget('0.009', 'KWD')).toBe(9);
  for (const value of ['1.235', '1e2', '-1', ''])
    expect(parseBudget(value, 'DKK')).toBe('precision');
  expect(parseBudget('9999999999999999999', 'DKK')).toBe('maximum');
  expect(parseBudget('1.1', 'JPY')).toBe('precision');
  expect(displayBudget(12550, 'DKK').replace(/\s/g, ' ')).toBe('DKK 125.50');
  expect(displayBudget(12, 'JPY').replace(/\s/g, ' ')).toBe('JPY 12');
});

it('distinguishes the maximum estimate from currency precision', () => {
  for (const [currency, limit, over] of [
    ['DKK', '9999999999.99', '10000000000.00'],
    ['JPY', '999999999999', '1000000000000'],
    ['KWD', '999999999.999', '1000000000.000'],
  ] as const) {
    expect(parseBudget(limit, currency)).toBe(999_999_999_999);
    expect(parseBudget(over, currency)).toBe('maximum');
    expect(parseBudget(limit + (currency === 'JPY' ? '.1' : '1'), currency)).toBe('precision');
  }
});
