import { connectorScopes, type ConnectorScope } from './index';
import type { Playbook } from './playbooks';
import {
  httpsLinkSchema,
  taskLimits,
  taskSizes,
  taskStates,
  type Task,
  type TaskSize,
} from './tasks';
import { z } from './zod';

const supportedScopeSet = new Set<string>(connectorScopes);

/**
 * Normalizes a requested OAuth scope list for the Claude connector:
 * - Omitted/empty defaults to all supported scopes (`['identity', 'chapter:read', 'tasks:write']`).
 * - Any unknown scope returns `null` so the authorization endpoint rejects it with `invalid_scope`.
 * - Known subsets are deduplicated and returned in canonical `connectorScopes` order without
 *   silently escalating narrower requests.
 */
export function normalizeConnectorScopes(requested: readonly string[]): ConnectorScope[] | null {
  const cleaned = requested.map((entry) => entry.trim()).filter(Boolean);
  if (cleaned.length === 0) return [...connectorScopes];
  if (!cleaned.every((entry) => supportedScopeSet.has(entry))) return null;
  const asked = new Set(cleaned);
  return connectorScopes.filter((entry) => asked.has(entry));
}

/** Input schema for `list_open_tasks`: optional case-insensitive team name and task size filter. */
export const listOpenTasksInputSchema = z.object({
  team: z
    .string()
    .trim()
    .max(80)
    .optional()
    .describe('Optional team name to filter open tasks by (case-insensitive).'),
  size: z
    .enum(taskSizes)
    .optional()
    .describe('Optional task size filter: small, medium, or large.'),
});
export type ListOpenTasksInput = z.infer<typeof listOpenTasksInputSchema>;

/** Input schema for `get_task`: the ID of a single task in the member’s chapter. */
export const getTaskInputSchema = z.object({
  taskId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .describe('The ID of the task to read, from list_my_tasks or list_open_tasks.'),
});
export type GetTaskInput = z.infer<typeof getTaskInputSchema>;

/** Input schema for `find_playbook`: a topic, keyword, or phrase to search published playbooks. */
export const findPlaybookInputSchema = z.object({
  topic: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .describe('A topic, keyword, or phrase to search for in published chapter playbooks.'),
});
export type FindPlaybookInput = z.infer<typeof findPlaybookInputSchema>;

/** Compact summary of one task returned by list tools. */
export const connectorTaskSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  state: z.enum(taskStates),
  size: z.enum(taskSizes),
  team: z.string().nullable(),
  due: z.iso.date().nullable(),
  holder: z.string().nullable(),
  reviewer: z.string().nullable(),
});
export type ConnectorTaskSummary = z.infer<typeof connectorTaskSummarySchema>;

/** Output schema for `list_my_tasks`. */
export const myTasksOutputSchema = z.object({
  chapter: z.string(),
  inProgress: z.array(connectorTaskSummarySchema),
  inReview: z.array(connectorTaskSummarySchema),
  toReview: z.array(connectorTaskSummarySchema),
});
export type MyTasksOutput = z.infer<typeof myTasksOutputSchema>;

/** Output schema for `list_open_tasks`. */
export const openTasksOutputSchema = z.object({
  chapter: z.string(),
  tasks: z.array(connectorTaskSummarySchema),
});
export type OpenTasksOutput = z.infer<typeof openTasksOutputSchema>;

/** One comment on a visible task returned by `get_task`. */
export const connectorTaskCommentSchema = z.object({
  id: z.string(),
  author: z.string(),
  at: z.iso.datetime(),
  body: z.string(),
  editedAt: z.iso.datetime().nullable(),
  viaClaude: z.boolean().optional(),
});
export type ConnectorTaskComment = z.infer<typeof connectorTaskCommentSchema>;

/** Output schema for `get_task`. */
export const taskDetailOutputSchema = z.object({
  id: z.string(),
  chapter: z.string(),
  title: z.string(),
  why: z.string(),
  done: z.string(),
  state: z.enum(taskStates),
  size: z.enum(taskSizes),
  team: z.string().nullable(),
  playbook: z.string().nullable(),
  due: z.iso.date().nullable(),
  holder: z.string().nullable(),
  reviewer: z.string().nullable(),
  suggestedBy: z.string().nullable(),
  submission: z
    .object({
      note: z.string(),
      links: z.array(z.string()),
      at: z.iso.datetime(),
      viaClaude: z.boolean().optional(),
    })
    .nullable(),
  comments: z.array(connectorTaskCommentSchema),
});
export type TaskDetailOutput = z.infer<typeof taskDetailOutputSchema>;

/** One published playbook returned by `find_playbook`. */
export const connectorPlaybookSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.string(),
  purpose: z.string(),
  owner: z.string().nullable(),
  reviewedAt: z.iso.datetime().nullable(),
  body: z.string(),
});
export type ConnectorPlaybook = z.infer<typeof connectorPlaybookSchema>;

/** Output schema for `find_playbook`. */
export const findPlaybookOutputSchema = z.object({
  chapter: z.string(),
  playbooks: z.array(connectorPlaybookSchema),
});
export type FindPlaybookOutput = z.infer<typeof findPlaybookOutputSchema>;

/** One crew role on an upcoming event returned by `list_upcoming_events`. */
export const connectorEventCrewRoleSchema = z.object({
  name: z.string(),
  holder: z.string().nullable(),
});
export type ConnectorEventCrewRole = z.infer<typeof connectorEventCrewRoleSchema>;

/** One upcoming published event returned by `list_upcoming_events`. */
export const connectorUpcomingEventSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  location: z.string(),
  audience: z.string(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  placesLeft: z.number().int().nonnegative(),
  signupOpen: z.boolean(),
  signup: z.enum(['confirmed', 'waiting']).nullable(),
  crewRoles: z.array(connectorEventCrewRoleSchema),
  attendees: z.array(z.string()).optional(),
});
export type ConnectorUpcomingEvent = z.infer<typeof connectorUpcomingEventSchema>;

/** Output schema for `list_upcoming_events`. */
export const upcomingEventsOutputSchema = z.object({
  chapter: z.string(),
  events: z.array(connectorUpcomingEventSchema),
});
export type UpcomingEventsOutput = z.infer<typeof upcomingEventsOutputSchema>;

/** Input schema for `claim_task`: previews by default; acts only when `confirmed` is `true` with the preview’s `confirmToken`. */
export const claimTaskInputSchema = z.object({
  taskId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .describe('The ID of the open task to claim, from list_open_tasks.'),
  confirmed: z
    .boolean()
    .optional()
    .describe(
      'Leave false or omitted first to preview what will happen without changing anything. Set to true alongside the confirmToken from that preview only after the member explicitly agrees.',
    ),
  confirmToken: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .optional()
    .describe(
      'Single-use confirmation token returned by the preview call. Required when confirmed is true.',
    ),
});
export type ClaimTaskInput = z.infer<typeof claimTaskInputSchema>;

/** Output schema for `claim_task`. */
export const claimTaskOutputSchema = z.object({
  status: z.enum(['preview', 'done']),
  chapter: z.string(),
  taskId: z.string(),
  taskTitle: z.string(),
  member: z.string(),
  confirmToken: z.string().nullable(),
  summary: z.string(),
});
export type ClaimTaskOutput = z.infer<typeof claimTaskOutputSchema>;

/** Input schema for `comment_on_task`: previews by default; posts only when `confirmed` is `true` with the preview’s `confirmToken`. */
export const commentOnTaskInputSchema = z.object({
  taskId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .describe('The ID of the board task to comment on, from list_my_tasks or list_open_tasks.'),
  body: z
    .string()
    .trim()
    .min(1)
    .max(taskLimits.text)
    .describe('Plain-text comment to post on the task (1 to 600 characters).'),
  confirmed: z
    .boolean()
    .optional()
    .describe(
      'Leave false or omitted first to preview the exact comment without posting it. Set to true alongside the confirmToken from that preview only after the member explicitly agrees.',
    ),
  confirmToken: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .optional()
    .describe(
      'Single-use confirmation token returned by the preview call. Required when confirmed is true.',
    ),
});
export type CommentOnTaskInput = z.infer<typeof commentOnTaskInputSchema>;

/** Output schema for `comment_on_task`. */
export const commentOnTaskOutputSchema = z.object({
  status: z.enum(['preview', 'done']),
  chapter: z.string(),
  taskId: z.string(),
  taskTitle: z.string(),
  member: z.string(),
  body: z.string(),
  commentId: z.string().nullable(),
  confirmToken: z.string().nullable(),
  summary: z.string(),
});
export type CommentOnTaskOutput = z.infer<typeof commentOnTaskOutputSchema>;

/** Input schema for `submit_task`: previews by default; submits only when `confirmed` is `true` with the preview’s `confirmToken`. */
export const submitTaskInputSchema = z.object({
  taskId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .describe('The ID of the in-progress task the member holds, from list_my_tasks.'),
  note: z
    .string()
    .trim()
    .min(1)
    .max(taskLimits.text)
    .describe('A short note explaining what was done (1 to 600 characters).'),
  links: z
    .array(httpsLinkSchema)
    .min(1)
    .max(taskLimits.links)
    .refine((links) => new Set(links).size === links.length, {
      message: 'Each proof link must be unique.',
    })
    .describe('One to five unique https:// links proving the finished work.'),
  confirmed: z
    .boolean()
    .optional()
    .describe(
      'Leave false or omitted first to preview the submission without changing anything. Set to true alongside the confirmToken from that preview only after the member explicitly agrees.',
    ),
  confirmToken: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .optional()
    .describe(
      'Single-use confirmation token returned by the preview call. Required when confirmed is true.',
    ),
});
export type SubmitTaskInput = z.infer<typeof submitTaskInputSchema>;

/** Output schema for `submit_task`. */
export const submitTaskOutputSchema = z.object({
  status: z.enum(['preview', 'done']),
  chapter: z.string(),
  taskId: z.string(),
  taskTitle: z.string(),
  member: z.string(),
  note: z.string(),
  links: z.array(z.string()),
  reviewer: z.string().nullable(),
  confirmToken: z.string().nullable(),
  summary: z.string(),
});
export type SubmitTaskOutput = z.infer<typeof submitTaskOutputSchema>;

/** A member’s Claude connection status in one chapter, read by their profile settings. */
export const connectorStatusSchema = z.object({
  connected: z.boolean(),
  approvalCount: z.number().int().nonnegative(),
  lastUsedAt: z.iso.datetime().nullable(),
});
export type ConnectorStatus = z.infer<typeof connectorStatusSchema>;

/** Replaces internal `@[memberId]` tokens in a comment body with readable `@Name` mentions. */
export function formatCommentMentions(
  body: string,
  mentions: readonly { id: string; name: string }[],
): string {
  const byId = new Map(mentions.map(({ id, name }) => [id, name]));
  return body.replace(/@\[([^\]]+)\]/g, (raw, id: string) => {
    const name = byId.get(id);
    return name ? `@${name}` : raw;
  });
}

/** Filters open board tasks by optional case-insensitive team name and task size. */
export function filterOpenTasks(
  tasks: readonly Task[],
  teamNames: ReadonlyMap<string, string>,
  { team, size }: { team?: string | undefined; size?: TaskSize | undefined },
): Task[] {
  const wantedTeam = team?.trim().toLowerCase() ?? '';
  return tasks.filter((task) => {
    if (task.state !== 'open') return false;
    if (size && task.size !== size) return false;
    if (wantedTeam) {
      const name = (task.teamId ? (teamNames.get(task.teamId) ?? '') : '').toLowerCase();
      if (!name.includes(wantedTeam)) return false;
    }
    return true;
  });
}

/** Splits a search topic into unique lowercase word tokens, handling basic plural/stem forms. */
function topicTokens(topic: string): string[] {
  const words = topic
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  return [...new Set(words)];
}

const englishSuffix = /(?:ships?|ments?|tions?|sions?|ings?|ies|ers?|ed|es|s)$/;

/** Whether `haystack` matches a query token, allowing explicit English suffix stripping (e.g. sponsor/sponsorship) with a stem of at least 4 characters. */
function matchesToken(haystack: string, token: string): boolean {
  if (haystack.includes(token)) return true;
  const stem = token.replace(englishSuffix, '');
  if (stem !== token && stem.length >= 4 && haystack.includes(stem)) return true;
  if (token.length >= 5 && token.endsWith('s') && haystack.includes(token.slice(0, -1))) {
    return true;
  }
  return false;
}

/** Ranks published chapter playbooks matching a topic query, strongest matches first. */
export function matchPlaybooks(
  guides: readonly Playbook[],
  topic: string,
  limit = 5,
): ConnectorPlaybook[] {
  const phrase = topic.trim().toLowerCase();
  const tokens = topicTokens(phrase);
  if (tokens.length === 0) return [];

  const scored = guides
    .map((guide) => {
      const title = guide.title.toLowerCase();
      const category = guide.category.toLowerCase();
      const purpose = guide.purpose.toLowerCase();
      const body = guide.body.toLowerCase();
      const all = `${title}\n${category}\n${purpose}\n${body}`;

      let matchedTokens = 0;
      let score = 0;
      for (const token of tokens) {
        let hit = false;
        if (matchesToken(title, token)) {
          score += 4;
          hit = true;
        }
        if (matchesToken(category, token)) {
          score += 3;
          hit = true;
        }
        if (matchesToken(purpose, token)) {
          score += 2;
          hit = true;
        }
        if (matchesToken(body, token)) {
          score += 1;
          hit = true;
        }
        if (hit) matchedTokens += 1;
      }
      if (all.includes(phrase)) score += 5;

      return { guide, matchedTokens, score };
    })
    .filter(({ score }) => score > 0);

  // Prefer guides that match every token when any exist; otherwise keep partial matches for multi-word queries.
  const exactAll = scored.filter(({ matchedTokens }) => matchedTokens === tokens.length);
  const chosen = exactAll.length > 0 ? exactAll : scored;

  return chosen
    .sort((a, b) => b.score - a.score || a.guide.title.localeCompare(b.guide.title, 'en'))
    .slice(0, limit)
    .map(({ guide }) => ({
      id: guide.id,
      title: guide.title,
      category: guide.category,
      purpose: guide.purpose,
      owner: guide.owner,
      reviewedAt: guide.reviewedAt,
      body: guide.body,
    }));
}

const claudePromptLimits = {
  title: 160,
  chapter: 60,
  taskId: 128,
} as const;

function sanitizePromptSegment(value: string, maxLength: number): string {
  const withoutControls = Array.from(value, (char) => {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 0xd800 && code <= 0xdfff) return '';
    return code < 32 || code === 127 ? ' ' : char;
  }).join('');
  const collapsed = withoutControls.replace(/\s+/g, ' ').trim();
  const chars = Array.from(collapsed);
  if (chars.length <= maxLength) return collapsed;
  return `${chars
    .slice(0, maxLength - 1)
    .join('')
    .trimEnd()}…`;
}

/** Returns the chapter connector MCP endpoint address for an app origin. */
export function connectorAddressFor(origin: string): string {
  const trimmed = origin.trim();
  try {
    return new URL('/mcp', trimmed).href;
  } catch {
    return `${trimmed.replace(/\/+$/, '')}/mcp`;
  }
}

/** Public task fields used to build a Claude prompt (never includes private notes, tokens, or emails). */
export interface ClaudeTaskLinkInput {
  chapterName: string;
  taskId: string;
  taskTitle: string;
}

/** Builds a plain-English, length-bounded prompt naming a task so Claude can read it via `get_task`. */
export function claudeTaskPrompt({ chapterName, taskId, taskTitle }: ClaudeTaskLinkInput): string {
  const title = sanitizePromptSegment(taskTitle, claudePromptLimits.title) || 'this task';
  const chapter = sanitizePromptSegment(chapterName, claudePromptLimits.chapter);
  const id = sanitizePromptSegment(taskId, claudePromptLimits.taskId).replace(/\s+/g, '');
  const ref = id ? ` (task ID: ${id})` : '';
  const where = chapter ? ` in ${chapter}` : '';
  return `Help me work on "${title}"${ref}${where} on nucleate.app. Use get_task to read the task details and any linked playbook, then suggest next steps.`;
}

/** Builds the `https://claude.ai/new?q=...` URL that opens Claude with a prompt naming the task. */
export function claudeTaskUrl(input: ClaudeTaskLinkInput): string {
  return `https://claude.ai/new?q=${encodeURIComponent(claudeTaskPrompt(input))}`;
}
