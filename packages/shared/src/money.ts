import { z } from './zod';

/** Upper bound in the currency’s smallest unit for proposals and event budgets. */
export const budgetMaximum = 999_999_999_999;

/**
 * A currency as it is kept and told: the three capitals of its code, whether the reader's platform
 * lists it or not. The one form for it, in a chapter's settings, a proposal and an event's budget.
 */
export const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/);

/**
 * Every currency the platform offers, A to Z by code, with each of `also` among them: a chapter
 * starts in its home country's currency, which can be newer than a platform has heard of.
 */
export const currencies = (...also: string[]): string[] =>
  [...new Set([...Intl.supportedValuesOf('currency'), ...also])].sort();

function money(code: string) {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: code,
    currencyDisplay: 'code',
  });
}

export const budgetFractionDigits = (currency: string) =>
  money(currency).resolvedOptions().maximumFractionDigits ?? 0;

/** Convert the typed decimal exactly, using the currency's own number of fraction digits. */
export function parseBudget(typed: string, currency: string): number | 'precision' | 'maximum' {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(typed.trim());
  if (!match) return 'precision';
  const digits = budgetFractionDigits(currency);
  const fraction = match[2] ?? '';
  if (fraction.length > digits) return 'precision';
  const minor = Number((match[1] ?? '') + fraction.padEnd(digits, '0'));
  return minor <= budgetMaximum ? minor : 'maximum';
}

/** Show an estimate in the currency in which its proposer submitted it. */
export function displayBudget(minor: number, currency: string): string {
  const formatter = money(currency);
  return formatter.format(minor / 10 ** (formatter.resolvedOptions().maximumFractionDigits ?? 0));
}

/** Exact decimal representation for editing an already stored minor-unit amount. */
export const decimalAmount = (minor: number, currency: string) =>
  (minor / 10 ** budgetFractionDigits(currency)).toFixed(budgetFractionDigits(currency));
