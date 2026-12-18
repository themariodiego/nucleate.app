import { can, isOnBoard, type Role, type Task } from '@nucleate/shared';
import { paletteWords } from '../text/palette';
import type { Place } from './navigation';

export type PaletteGroup = 'actions' | 'places' | 'tasks';

export interface PaletteMember {
  role: Role;
  onPartnershipsTeam: boolean;
}

export type PaletteRoute =
  | '/$chapter/people'
  | '/$chapter/teams'
  | '/$chapter/profile'
  | '/$chapter/profile/claude'
  | '/$chapter/search'
  | '/$chapter/feedback'
  | '/$chapter/partners'
  | '/$chapter/invitations'
  | '/$chapter/onboarding'
  | '/$chapter/health'
  | '/$chapter/settings'
  | '/$chapter/settings/import';

export type PaletteDestination =
  | { kind: 'start-session' }
  | { kind: 'place'; place: Place }
  | { kind: 'route'; to: PaletteRoute }
  | { kind: 'task'; taskId: string };

export interface PaletteItem {
  id: string;
  group: PaletteGroup;
  label: string;
  meta?: string;
  keywords?: readonly string[];
  destination: PaletteDestination;
}

export interface PaletteSection {
  group: PaletteGroup;
  label: string;
  items: readonly PaletteItem[];
}

const groupOrder: readonly PaletteGroup[] = ['actions', 'places', 'tasks'];
const defaultMaxTasks = 8;

const queryTerms = (query: string): readonly string[] =>
  query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => term.length > 0);

const matchesAllTerms = (haystack: string, terms: readonly string[]): boolean =>
  terms.every((term) => haystack.includes(term));

/** Builds the top-level quick actions offered in the command palette. */
export function buildPaletteActions(): PaletteItem[] {
  return [
    {
      id: 'action:start-session',
      group: 'actions',
      label: paletteWords.actions.startSession,
      keywords: ['focus', 'timer', 'work', 'session', 'start'],
      destination: { kind: 'start-session' },
    },
  ];
}

/** Builds the chapter places a member may jump to, gated strictly via `can(...)`. */
export function buildPalettePlaces(
  member: PaletteMember,
  options: { signInLinks: boolean },
): PaletteItem[] {
  const placeItem = (place: Place, label: string, keywords: readonly string[]): PaletteItem => ({
    id: `place:${place}`,
    group: 'places',
    label,
    keywords,
    destination: { kind: 'place', place },
  });
  const routeItem = (
    to: PaletteRoute,
    label: string,
    keywords: readonly string[],
  ): PaletteItem => ({
    id: `route:${to}`,
    group: 'places',
    label,
    keywords,
    destination: { kind: 'route', to },
  });

  const items: PaletteItem[] = [
    placeItem('home', paletteWords.places.home, ['feed', 'updates', 'notifications', 'xp']),
    placeItem('board', paletteWords.places.board, ['tasks', 'kanban', 'open']),
    placeItem('focus', paletteWords.places.focus, ['session', 'timer', 'week']),
    placeItem('rank', paletteWords.places.rank, ['leaderboard', 'season', 'perks', 'xp']),
    placeItem('events', paletteWords.places.events, ['calendar', 'meetups', 'proposals']),
    placeItem('playbooks', paletteWords.places.playbooks, ['guides', 'docs', 'handbook']),
    placeItem('growth', paletteWords.places.growth, [
      'goals',
      '1:1',
      'one-on-ones',
      'opportunities',
      'record',
    ]),
    routeItem('/$chapter/people', paletteWords.places.people, ['members', 'directory', 'roles']),
    routeItem('/$chapter/teams', paletteWords.places.teams, ['groups', 'coordinators']),
    routeItem('/$chapter/profile', paletteWords.places.profile, [
      'profile',
      'account',
      'photo',
      'time zone',
      'email',
    ]),
    routeItem('/$chapter/profile/claude', paletteWords.places.connectClaude, [
      'connector',
      'mcp',
      'ai',
      'claude',
    ]),
    routeItem('/$chapter/search', paletteWords.places.search, [
      'find',
      'tasks',
      'playbooks',
      'events',
      'people',
    ]),
    routeItem('/$chapter/feedback', paletteWords.places.feedback, [
      'problem',
      'idea',
      'praise',
      'bug',
    ]),
  ];

  if (can(member, 'see-partners', { onPartnershipsTeam: member.onPartnershipsTeam })) {
    items.push(
      routeItem('/$chapter/partners', paletteWords.places.partners, ['sponsors', 'pipeline']),
    );
  }
  if (options.signInLinks && can(member, 'invite')) {
    items.push(
      routeItem('/$chapter/invitations', paletteWords.places.invitations, ['invite', 'email']),
    );
  }
  if (can(member, 'manage-onboarding')) {
    items.push(
      routeItem('/$chapter/onboarding', paletteWords.places.onboarding, [
        'checklist',
        'first steps',
      ]),
    );
  }
  if (can(member, 'see-chapter-health')) {
    items.push(
      routeItem('/$chapter/health', paletteWords.places.health, ['metrics', 'stats', 'export']),
    );
  }
  if (can(member, 'change-settings')) {
    items.push(
      routeItem('/$chapter/settings', paletteWords.places.settings, [
        'accent',
        'slack',
        'time zone',
        'chapter',
      ]),
    );
  }
  if (can(member, 'import-data')) {
    items.push(
      routeItem('/$chapter/settings/import', paletteWords.places.import, ['csv', 'tsv', 'upload']),
    );
  }

  return items;
}

/**
 * Matches on-board chapter tasks for the palette, omitting off-board drafts and suggestions,
 * ranking title prefix and substring matches ahead of secondary team/state/holder matches.
 */
export function buildPaletteTasks(
  tasks: readonly Task[],
  teams: readonly { id: string; name: string }[],
  query: string,
  maxTasks = defaultMaxTasks,
): PaletteItem[] {
  const teamById = new Map(teams.map((team) => [team.id, team.name]));
  const terms = queryTerms(query);
  const normalized = query.trim().toLowerCase();

  const scored: { item: PaletteItem; rank: number; order: number }[] = [];

  for (let index = 0; index < tasks.length; index++) {
    const task = tasks[index];
    if (!task || !isOnBoard(task.state)) continue;

    const stateLabel = paletteWords.taskStates[task.state];
    const teamName = task.teamId ? teamById.get(task.teamId) : undefined;
    const holderName = task.holder?.name;
    const meta = teamName ? `${stateLabel} · ${teamName}` : stateLabel;
    const titleLower = task.title.toLowerCase();
    const haystack = [
      titleLower,
      stateLabel.toLowerCase(),
      teamName?.toLowerCase(),
      holderName?.toLowerCase(),
    ]
      .filter(Boolean)
      .join(' ');

    if (terms.length > 0 && !matchesAllTerms(haystack, terms)) continue;

    let rank = 2;
    if (normalized.length > 0) {
      if (titleLower.startsWith(normalized)) rank = 0;
      else if (titleLower.includes(normalized)) rank = 1;
    }

    const keywords: string[] = [stateLabel];
    if (teamName) keywords.push(teamName);
    if (holderName) keywords.push(holderName);

    scored.push({
      rank,
      order: index,
      item: {
        id: `task:${task.id}`,
        group: 'tasks',
        label: task.title,
        meta,
        keywords,
        destination: { kind: 'task', taskId: task.id },
      },
    });
  }

  scored.sort((a, b) => a.rank - b.rank || a.order - b.order);
  return scored.slice(0, maxTasks).map((entry) => entry.item);
}

/** Filters palette items by whitespace-separated case-insensitive terms. */
export function filterPaletteItems(items: readonly PaletteItem[], query: string): PaletteItem[] {
  const terms = queryTerms(query);
  if (terms.length === 0) return [...items];
  return items.filter((item) => {
    const haystack = [item.label, item.meta, ...(item.keywords ?? [])]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return matchesAllTerms(haystack, terms);
  });
}

/** Builds the complete filtered flat item list in group order: Actions, Places, Tasks. */
export function buildPaletteItems({
  member,
  tasks,
  teams,
  query,
  signInLinks,
  maxTasks = defaultMaxTasks,
}: {
  member: PaletteMember;
  tasks: readonly Task[];
  teams: readonly { id: string; name: string }[];
  query: string;
  signInLinks: boolean;
  maxTasks?: number;
}): PaletteItem[] {
  const staticItems = [...buildPaletteActions(), ...buildPalettePlaces(member, { signInLinks })];
  const matchedStatic = filterPaletteItems(staticItems, query);
  const matchedTasks = buildPaletteTasks(tasks, teams, query, maxTasks);
  return [...matchedStatic, ...matchedTasks];
}

/** Groups a flat item list by command group, preserving order and omitting empty sections. */
export function groupPaletteItems(items: readonly PaletteItem[]): PaletteSection[] {
  const sections: PaletteSection[] = [];
  for (const group of groupOrder) {
    const grouped = items.filter((item) => item.group === group);
    if (grouped.length > 0) {
      sections.push({ group, label: paletteWords.groups[group], items: grouped });
    }
  }
  return sections;
}

/** Moves the active combobox index cleanly with wrap-around for ArrowDown, ArrowUp, Home and End. */
export function nextActiveIndex(
  current: number,
  count: number,
  key: 'ArrowDown' | 'ArrowUp' | 'Home' | 'End',
): number {
  if (count <= 0) return -1;
  switch (key) {
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    case 'ArrowDown':
      return current < 0 ? 0 : (current + 1) % count;
    case 'ArrowUp':
      return current <= 0 ? count - 1 : current - 1;
  }
}

/** Announces available results without claiming no matches while tasks are still loading. */
export function paletteAnnouncement(
  itemCount: number,
  taskStatus: 'loading' | 'ready' | 'error',
): string {
  if (itemCount === 0) {
    return taskStatus === 'loading' ? paletteWords.loadingTasks : paletteWords.empty;
  }
  return paletteWords.resultCount(itemCount);
}

/** Resolves a palette destination to its chapter pathname for same-route focus handling. */
export function destinationPath(chapter: string, destination: PaletteDestination): string {
  switch (destination.kind) {
    case 'start-session':
      return `/${chapter}/focus`;
    case 'place':
      return `/${chapter}/${destination.place}`;
    case 'route':
      return destination.to.replace('/$chapter', `/${chapter}`);
    case 'task':
      return `/${chapter}/task/${destination.taskId}`;
  }
}
