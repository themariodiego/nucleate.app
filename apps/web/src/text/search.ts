/** Wording for chapter-wide search (story 4.5; N9), loaded lazily with the Search screen. */
export const searchWords = {
  title: 'Search',
  whatFor: (chapter: string) => `Find tasks, playbooks, events and people in ${chapter}.`,
  fieldLabel: 'Search tasks, playbooks, events and people',
  placeholder: 'Search by title, skill, place or keyword',
  clear: 'Clear',
  clearSearch: 'Clear search',
  idle: 'Search across your chapter’s tasks, playbooks, events and people.',
  searching: 'Searching…',
  failed: 'Search results could not be loaded.',
  noMatches: 'No matching results.',
  noResults: (query: string) => `No results for “${query}”.`,
  summary: (count: number, groups: number) => {
    const items = count === 1 ? '1 result' : `${count} results`;
    const kinds = groups === 1 ? '1 group' : `${groups} groups`;
    return `${items} in ${kinds}.`;
  },
  more: (limit: number) => `Showing the first ${limit} matches. Add more words to narrow it down.`,
  groups: {
    tasks: 'Tasks',
    playbooks: 'Playbooks',
    events: 'Events',
    people: 'People',
  },
  taskStates: {
    open: 'Open',
    'in progress': 'In progress',
    'in review': 'In review',
    done: 'Done',
    draft: 'Draft',
    suggested: 'Suggestion',
    declined: 'Not published',
  },
  taskSizes: {
    small: 'Small',
    medium: 'Medium',
    large: 'Large',
  },
  due: (day: string) => `Due ${day}`,
  heldBy: (name: string) => `Held by ${name}`,
  finishedBy: (name: string) => `Finished by ${name}`,
  eventKinds: {
    draft: 'Draft',
    proposal: 'Your proposal',
    review: 'Awaiting review',
    past: 'Past',
  },
  paused: 'Paused',
  onTeams: (teams: string) => `On ${teams}`,
} as const;
