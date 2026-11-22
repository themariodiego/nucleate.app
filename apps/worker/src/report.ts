import { DrizzleQueryError } from 'drizzle-orm/errors';

/**
 * What the log is told of a failure: where it happened and what kind it was, and for a failed
 * query its statement, which holds a question mark for each value. Never an error's own message:
 * a failed query's message carries its values, and those are emails and ids.
 */
export const reportOf = (error: unknown, where: string): string => {
  const what = error instanceof DrizzleQueryError ? `a failed query: ${error.query}` : 'an error';
  return `${where}: ${what} (${error instanceof Error ? error.name : typeof error})`;
};
