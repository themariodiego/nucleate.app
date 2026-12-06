import { expect, it } from 'vitest';
import { amountInMinor, showAmount } from './crew';

it('reads exact decimal strings in the event currency and refuses ambiguous precision', () => {
  expect(amountInMinor('0.29', 'DKK')).toBe(29);
  expect(amountInMinor('0.000', 'DKK')).toBeUndefined();
  expect(amountInMinor('9.9', 'JPY')).toBeUndefined();
  expect(amountInMinor('3', 'JPY')).toBe(3);
  expect(amountInMinor('7.123', 'KWD')).toBe(7123);
  expect(amountInMinor('1e3', 'DKK')).toBeUndefined();
  expect(amountInMinor('-1', 'DKK')).toBeUndefined();
  expect(amountInMinor('10000000000', 'DKK')).toBeUndefined();
  expect(showAmount(7123, 'KWD')).toMatch(/KWD\s7\.123/);
});
