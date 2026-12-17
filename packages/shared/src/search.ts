import { searchKey } from './people';
import { roles } from './permissions';
import { memberStatuses } from './profile';
import { proposalStatuses } from './proposals';
import { taskSizes, taskStates } from './tasks';
import { z } from './zod';

/** Bounds for chapter-wide search queries and grouped responses (story 4.5; N9). */
export const searchLimits = {
  maxQuery: 100,
  perGroup: 10,
  maxTotal: 40,
} as const;

/** Query string validation for `GET /api/c/:chapter/search?q=...`. */
export const searchQuerySchema = z.object({
  q: z.string().max(searchLimits.maxQuery).default(''),
});

/** The kinds of event-related records returned inside the Events search group. */
export const searchEventKinds = ['event', 'draft', 'proposal', 'review'] as const;
export type SearchEventKind = (typeof searchEventKinds)[number];

/** One matching task in chapter search results. */
export const searchTaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  state: z.enum(taskStates),
  size: z.enum(taskSizes),
  team: z.string().nullable(),
  due: z.string().nullable(),
  holder: z.string().nullable(),
});
export type SearchTask = z.infer<typeof searchTaskSchema>;

/** One matching published playbook in chapter search results. */
export const searchPlaybookSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.string(),
  purpose: z.string(),
});
export type SearchPlaybook = z.infer<typeof searchPlaybookSchema>;

/** One matching event, visible draft, or visible proposal in chapter search results. */
export const searchEventSchema = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.enum(searchEventKinds),
  startsAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable(),
  roughDate: z.string().nullable(),
  location: z.string(),
  proposalStatus: z.enum(proposalStatuses).nullable(),
});
export type SearchEvent = z.infer<typeof searchEventSchema>;

/** One matching chapter member in search results, projected without private emails. */
export const searchPersonSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.enum(roles),
  status: z.enum(memberStatuses).optional(),
  photo: z.string().nullable(),
  line: z.string(),
  skills: z.array(z.string()),
  teams: z.array(z.string()),
});
export type SearchPerson = z.infer<typeof searchPersonSchema>;

/** Grouped search results scoped to the verified member's chapter. */
export const searchResultsSchema = z.object({
  memberId: z.string(),
  timeZone: z.string(),
  tasks: z.array(searchTaskSchema).max(searchLimits.perGroup),
  playbooks: z.array(searchPlaybookSchema).max(searchLimits.perGroup),
  events: z.array(searchEventSchema).max(searchLimits.perGroup),
  people: z.array(searchPersonSchema).max(searchLimits.perGroup),
  more: z.object({
    tasks: z.boolean(),
    playbooks: z.boolean(),
    events: z.boolean(),
    people: z.boolean(),
  }),
});
export type SearchResults = z.infer<typeof searchResultsSchema>;

/** Normalised whitespace-separated search terms using the app's accent-folding key. */
export function searchTermsOf(query: string): string[] {
  const normalized = searchKey(query);
  return normalized ? normalized.split(' ') : [];
}

/**
 * Scores a searchable record against a normalised query and its terms.
 * Returns `0` for primary prefix match, `1` for primary substring match, `2` when every term sits
 * in the primary field, `3` when every term sits across primary or secondary fields, or `null`.
 */
export function searchMatchRank(
  normalizedQuery: string,
  terms: readonly string[],
  primary: string,
  secondary: readonly (string | null | undefined)[],
): number | null {
  if (terms.length === 0) return null;
  const primaryKey = searchKey(primary);
  const parts = [
    primaryKey,
    ...secondary.filter((part): part is string => Boolean(part)).map(searchKey),
  ];
  if (!terms.every((term) => parts.some((part) => part.includes(term)))) return null;
  if (primaryKey.startsWith(normalizedQuery)) return 0;
  if (primaryKey.includes(normalizedQuery)) return 1;
  if (terms.every((term) => primaryKey.includes(term))) return 2;
  return 3;
}
