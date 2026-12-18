import { searchKey, startingSettings, type SearchResults } from '@nucleate/shared';
import { searchTermsOf } from '@nucleate/shared/search';
import type { Transaction } from './chapter-store';
import { settings, teams } from './schema';
import { searchEvents, searchPeople } from './search-events';
import { searchPlaybooks, searchTasks, type SearchActor } from './search-tasks';

function chapterTimeZone(tx: Transaction): string {
  return (
    tx.select({ timeZone: settings.timeZone }).from(settings).get()?.timeZone ??
    startingSettings.timeZone
  );
}

/**
 * Searches tasks, playbooks, events and people inside a single chapter store (story 4.5; N9).
 * Respects every role and privacy boundary and never reads private personal or lead-only tables.
 */
export function searchChapter(
  tx: Transaction,
  actor: SearchActor,
  rawQuery: string,
  now: Date,
): SearchResults {
  const trimmed = rawQuery.trim();
  const timeZone = chapterTimeZone(tx);
  const normalized = searchKey(trimmed);
  const terms = searchTermsOf(trimmed);

  if (terms.length === 0) {
    return {
      memberId: actor.id,
      timeZone,
      tasks: [],
      playbooks: [],
      events: [],
      people: [],
      more: { tasks: false, playbooks: false, events: false, people: false },
    };
  }

  const teamNames = new Map(
    tx
      .select({ id: teams.id, name: teams.name })
      .from(teams)
      .all()
      .map(({ id, name }) => [id, name]),
  );

  const taskResults = searchTasks(tx, actor, normalized, terms, teamNames);
  const playbookResults = searchPlaybooks(tx, normalized, terms);
  const eventResults = searchEvents(tx, actor, normalized, terms, now);
  const personResults = searchPeople(tx, actor, normalized, terms, teamNames);

  return {
    memberId: actor.id,
    timeZone,
    tasks: taskResults.items,
    playbooks: playbookResults.items,
    events: eventResults.items,
    people: personResults.items,
    more: {
      tasks: taskResults.more,
      playbooks: playbookResults.more,
      events: eventResults.more,
      people: personResults.more,
    },
  };
}
